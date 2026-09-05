import Foundation
import UIKit

/// A property value. Heterogeneous dictionaries aren't Encodable, and the spec
/// needs strings, numbers, booleans and `topics[]`, so the union is explicit.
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

/// One queued event, already stamped with the global properties.
struct AnalyticsEnvelope: Encodable, Sendable {
    let event: String
    let properties: [String: AnalyticsValue]
}

/// Product event tracking, per the Lokips tracking spec.
///
/// Deliberately fire-and-forget: `track` never throws, never blocks the caller,
/// and a dead network or a backend without the ingest route can only cost
/// events, never break a screen. Analytics that can break the app is worse
/// than no analytics.
///
/// Events are batched and persisted to disk, so a force-quit between flushes
/// doesn't silently lose the funnel steps the spec is built on.
actor Analytics {
    static let shared = Analytics()

    /// Property names the spec forbids sending. Checked on every event rather
    /// than trusted to call sites: "Do not send passwords, OTP codes, raw
    /// tokens, or full message bodies."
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
    /// Hard ceiling on undelivered events.
    ///
    /// Delivery failures are retained for retry, which is right for a flaky
    /// network but wrong for a permanent one — a backend without the ingest
    /// route 404s every flush, and the queue would then grow for the life of
    /// the install. Oldest events are dropped first: recent behaviour is worth
    /// more than a week-old backlog nobody can deliver.
    private let maxQueued = 500
    private let storeURL: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("lokips_analytics_queue.json")
    }()

    init(service: any AnalyticsTransport = AnalyticsIngestService()) {
        self.service = service
    }

    // MARK: - Identity

    /// Refresh the per-user global properties. Call on sign-in, on sign-out
    /// (with nil) and whenever the plan changes, so `plan` on an event is the
    /// plan at the time of the action rather than at launch.
    func identify(userId: String?, accountType: String?, plan: String?, isInternal: Bool) {
        globals["user_id"] = userId.map(AnalyticsValue.string)
        globals["account_type"] = accountType.map(AnalyticsValue.string)
        globals["plan"] = plan.map(AnalyticsValue.string)
        globals["is_internal"] = .bool(isInternal)
    }

    // MARK: - Sessions

    /// Idempotent: the scene can report `.active` more than once for one
    /// visit (returning from a system alert or the app switcher), and each of
    /// those is the same session, not a new one.
    func startSession(source: SessionSource) {
        guard !sessionActive else { return }
        sessionActive = true
        sessionId = UUID().uuidString
        sessionStart = Date()
        firedOnce.removeAll()
        track(.sessionStarted, ["source": .string(source.rawValue)])
    }

    /// No-op unless a session is open. A cold launch passes through `.inactive`
    /// before `.active`, which otherwise emitted a session_ended for a session
    /// that had never started — with a duration measured from process start.
    func endSession() {
        guard sessionActive else { return }
        sessionActive = false
        let seconds = Int(Date().timeIntervalSince(sessionStart).rounded())
        track(.sessionEnded, ["duration_sec": .int(seconds)])
        flushSoon(immediate: true)
    }

    enum SessionSource: String, Sendable { case cold, notif, deep_link }

    // MARK: - Tracking

    /// Record an event. Global properties are attached here so no call site can
    /// forget them.
    func track(_ event: AnalyticsEvent, _ properties: [String: AnalyticsValue] = [:]) {
        var props = globals
        for (k, v) in properties {
            guard !Self.forbiddenKeys.contains(k.lowercased()) else {
                // Strip and complain, don't trap. Dropping the property is the
                // safety property the spec asks for; crashing the app over a
                // logging mistake would be a worse bug than the one it catches.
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
        // Makes the wiring observable in the console during QA — the spec asks
        // for each P0 event to be fired once on every client before launch.
        print("[analytics] \(event.rawValue) \(properties.keys.sorted())")
        #endif
        queue.append(AnalyticsEnvelope(event: event.rawValue, properties: props))
        if queue.count > maxQueued {
            queue.removeFirst(queue.count - maxQueued)
        }
        persist()
        flushSoon(immediate: queue.count >= maxBatch)
    }

    /// Fire at most once per `key` per session.
    ///
    /// The spec calls out double-firing as a blocker ("Double-fire on one tap
    /// must be fixed before any intern report"), and impression-style events —
    /// `post_viewed`, `wn_tool_impression`, `ad_impression` — re-fire every
    /// time a cell is recycled back into view without this.
    func trackOnce(_ event: AnalyticsEvent, key: String, _ properties: [String: AnalyticsValue] = [:]) {
        let dedupe = "\(event.rawValue):\(key)"
        guard !firedOnce.contains(dedupe) else { return }
        firedOnce.insert(dedupe)
        track(event, properties)
    }

    // MARK: - Delivery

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
        // Snapshot a prefix by COUNT, not by value: events tracked while the
        // request is in flight must survive, and envelopes are not unique
        // enough to match on.
        let count = min(queue.count, maxBatch)
        let batch = Array(queue.prefix(count))
        do {
            try await service.send(batch)
            queue.removeFirst(min(count, queue.count))
            persist()
        } catch {
            // Keep the batch for the next attempt. Never surface to the user.
        }
    }

    /// Test seam: the events not yet delivered.
    var pending: [AnalyticsEnvelope] { queue }

    // MARK: - Persistence

    private func persist() {
        guard let data = try? JSONEncoder().encode(queue) else { return }
        try? data.write(to: storeURL, options: .atomic)
    }

    /// Reload anything a previous launch could not deliver.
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
