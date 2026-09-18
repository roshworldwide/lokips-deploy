import Foundation
import UIKit

enum AnalyticsValue: Encodable, Equatable, Sendable {
    case string(String)
    case int(Int)
    case double(Double)
    case bool(Bool)
    case strings([String])

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let v):  try c.encode(v)
        case .int(let v):     try c.encode(v)
        case .double(let v):  try c.encode(v)
        case .bool(let v):    try c.encode(v)
        case .strings(let v): try c.encode(v)
        }
    }
}

struct AnalyticsEnvelope: Encodable, Sendable {
    let event: String
    let properties: [String: AnalyticsValue]
}

actor Analytics {
    static let shared = Analytics()

    private static let forbiddenKeys: Set<String> = [
        "password", "passwd", "otp", "otp_code", "code", "token", "access_token",
        "refresh_token", "auth", "authorization", "secret", "body",
        "message_body", "message", "text", "query_text", "content",
    ]

    private var globals: [String: AnalyticsValue] = [:]
    private var queue: [AnalyticsEnvelope] = []
    private var firedOnce: Set<String> = []
    private var sessionId = UUID().uuidString
    private var sessionStart = Date()
    private var sessionActive = false
    private var flushTask: Task<Void, Never>?

    private let service: any AnalyticsTransport
    private let maxBatch = 40
    private let maxQueued = 500
    private let storeURL: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("lokips_analytics_queue.json")
    }()

    init(service: any AnalyticsTransport = AnalyticsIngestService()) {
        self.service = service
    }

    func identify(userId: String?, accountType: String?, plan: String?, isInternal: Bool) {
        globals["user_id"] = userId.map(AnalyticsValue.string)
        globals["account_type"] = accountType.map(AnalyticsValue.string)
        globals["plan"] = plan.map(AnalyticsValue.string)
        globals["is_internal"] = .bool(isInternal)
    }

    func startSession(source: SessionSource) {
        guard !sessionActive else { return }
        sessionActive = true
        sessionId = UUID().uuidString
        sessionStart = Date()
        firedOnce.removeAll()
        track(.sessionStarted, ["source": .string(source.rawValue)])
    }

    func endSession() {
        guard sessionActive else { return }
        sessionActive = false
        let seconds = Int(Date().timeIntervalSince(sessionStart).rounded())
        track(.sessionEnded, ["duration_sec": .int(seconds)])
        flushSoon(immediate: true)
    }

    enum SessionSource: String, Sendable { case cold, notif, deep_link }

    func track(_ event: AnalyticsEvent, _ properties: [String: AnalyticsValue] = [:]) {
        var props = globals
        for (k, v) in properties {
            guard !Self.forbiddenKeys.contains(k.lowercased()) else {
                #if DEBUG
                print("[analytics] dropped forbidden property '\(k)' on \(event.rawValue)")
                #endif
                continue
            }
            props[k] = v
        }
        props["platform"] = .string("ios")
        props["session_id"] = .string(sessionId)
        props["app_version"] = .string(Self.appVersion)
        props["timestamp"] = .int(Int(Date().timeIntervalSince1970 * 1000))

        #if DEBUG
        print("[analytics] \(event.rawValue) \(properties.keys.sorted())")
        #endif
        queue.append(AnalyticsEnvelope(event: event.rawValue, properties: props))
        if queue.count > maxQueued {
            queue.removeFirst(queue.count - maxQueued)
        }
        persist()
        flushSoon(immediate: queue.count >= maxBatch)
    }

    func trackOnce(_ event: AnalyticsEvent, key: String, _ properties: [String: AnalyticsValue] = [:]) {
        let dedupe = "\(event.rawValue):\(key)"
        guard !firedOnce.contains(dedupe) else { return }
        firedOnce.insert(dedupe)
        track(event, properties)
    }

    private func flushSoon(immediate: Bool) {
        flushTask?.cancel()
        flushTask = Task { [weak self] in
            if !immediate {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                if Task.isCancelled { return }
            }
            await self?.flush()
        }
    }

    func flush() async {
        guard !queue.isEmpty else { return }
        let count = min(queue.count, maxBatch)
        let batch = Array(queue.prefix(count))
        do {
            try await service.send(batch)
            queue.removeFirst(min(count, queue.count))
            persist()
        } catch {
        }
    }

    var pending: [AnalyticsEnvelope] { queue }

    private func persist() {
        guard let data = try? JSONEncoder().encode(queue) else { return }
        try? data.write(to: storeURL, options: .atomic)
    }

    func restore() {
        guard let data = try? Data(contentsOf: storeURL),
              let saved = try? JSONDecoder().decode([StoredEnvelope].self, from: data)
        else { return }
        queue = saved.map { AnalyticsEnvelope(event: $0.event, properties: $0.properties) }
    }

    private struct StoredEnvelope: Decodable {
        let event: String
        let properties: [String: AnalyticsValue]
    }

    private static var appVersion: String {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let b = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        return "\(v) (\(b))"
    }
}

extension AnalyticsValue: Decodable {
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let v = try? c.decode(Bool.self)      { self = .bool(v); return }
        if let v = try? c.decode(Int.self)       { self = .int(v); return }
        if let v = try? c.decode(Double.self)    { self = .double(v); return }
        if let v = try? c.decode([String].self)  { self = .strings(v); return }
        self = .string(try c.decode(String.self))
    }
}
