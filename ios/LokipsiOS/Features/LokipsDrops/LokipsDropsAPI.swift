import AVFoundation
import Foundation
import UIKit

/// The only file the server team edits.
/// Fill each method with the existing Lokips request. Do not change the screens.
///
/// Filled in for the Lokips API (backend/src/routes/drops.routes.ts):
/// - the feed is three reads: GET /drops/people, /drops/events and /drops/mine;
/// - uploads are multipart, the text fields before the file (the server reads
///   them first); photos go up as JPEG, videos with their length (`duration`)
///   so the server can cut them into 59-second drops;
/// - like is POST /drops/:id/like {liked}, seen is POST /drops/seen {ring};
/// - media and cover URLs may come back relative to the API's origin.
protocol DropsServing: Sendable {
    func loadFeed() async throws -> DropsFeed
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent
    func deleteEvent(id: String) async throws
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int) async throws -> [DropSegment]
    func deleteDrop(id: String, eventId: String?) async throws
    func sendReply(segmentId: String, text: String) async throws
    func setLiked(segmentId: String, liked: Bool) async throws
    func markSeen(ringId: String) async throws
}

struct LokipsDropsAPI: DropsServing {
    /// The API root, e.g. https://api.lokips.com/api/v1.
    var baseURL: URL
    /// The signed-in session's token (the app keeps it in an actor).
    var token: @Sendable () async -> String?

    func loadFeed() async throws -> DropsFeed {
        async let people: PeopleWire = send(path: "/drops/people")
        async let events: EventsWire = send(path: "/drops/events")
        async let mine: DropsWire = send(path: "/drops/mine")
        let feed = try await DropsFeed(
            people: people.people.map(person),
            events: events.events.map(event),
            mine: mine.drops.compactMap(segment)
        )
        DropsHandles.remember(feed)
        return feed
    }

    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        let cover = FileManager.default.temporaryDirectory.appendingPathComponent("cover-\(UUID().uuidString).jpg")
        try coverJPEG.write(to: cover)
        defer { try? FileManager.default.removeItem(at: cover) }
        let created: EventWire.Envelope = try await upload(
            path: "/drops/events",
            fields: [("name", name), ("location", location), ("hours", String(hours))],
            fileField: "cover", file: cover, filename: "cover.jpg", mime: "image/jpeg"
        )
        return event(created.event)
    }

    func deleteEvent(id: String) async throws {
        _ = try await raw(path: "/drops/events/\(id)", method: "DELETE")
    }

    /// `seconds` is the photo's length on screen (15, 30, 45 or 60). The server
    /// keeps a photo as one 0–0 window today, so it is sent as `duration` and,
    /// until the server stores it, a photo plays for the first length (see
    /// `segment`).
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int) async throws -> [DropSegment] {
        var fields: [(String, String)] = []
        if let eventId, !eventId.isEmpty { fields.append(("eventId", eventId)) }
        var file = fileURL
        var cleanup: URL?
        let filename: String
        let mime: String
        switch kind {
        case .photo:
            // The server takes JPEG photos only; the library may hand over HEIC or PNG.
            if !Self.isJPEG(fileURL) {
                guard let image = UIImage(contentsOfFile: fileURL.path), let jpeg = image.jpegData(compressionQuality: 0.9) else {
                    throw URLError(.cannotDecodeContentData)
                }
                let converted = FileManager.default.temporaryDirectory.appendingPathComponent("drop-\(UUID().uuidString).jpg")
                try jpeg.write(to: converted)
                file = converted
                cleanup = converted
            }
            filename = "drop.jpg"
            mime = "image/jpeg"
            fields.append(("duration", String(seconds)))
        case .video:
            let ext = fileURL.pathExtension.lowercased()
            let sent = ext == "mov" ? "mov" : (ext == "webm" ? "webm" : "mp4")
            filename = "drop.\(sent)"
            mime = sent == "mov" ? "video/quicktime" : (sent == "webm" ? "video/webm" : "video/mp4")
            if let length = try? await AVURLAsset(url: fileURL).load(.duration).seconds, length.isFinite, length > 0 {
                fields.append(("duration", String(format: "%.3f", length)))
            }
        }
        defer { if let cleanup { try? FileManager.default.removeItem(at: cleanup) } }
        let posted: DropsWire = try await upload(
            path: "/drops", fields: fields, fileField: "file", file: file, filename: filename, mime: mime
        )
        return posted.drops.compactMap(segment)
    }

    func deleteDrop(id: String, eventId: String?) async throws {
        _ = try await raw(path: "/drops/\(id)", method: "DELETE")
    }

    func sendReply(segmentId: String, text: String) async throws {
        _ = try await raw(path: "/drops/\(segmentId)/replies", method: "POST", body: try JSONEncoder().encode(["text": text]))
    }

    func setLiked(segmentId: String, liked: Bool) async throws {
        _ = try await raw(path: "/drops/\(segmentId)/like", method: "POST", body: try JSONEncoder().encode(["liked": liked]))
    }

    /// `ringId` is a person's id or `event:<id>`, as the server takes it. Your
    /// own ring ("me") is only marked on this phone: the server doesn't count
    /// your views of your own drops.
    func markSeen(ringId: String) async throws {
        guard ringId != "me" else { return }
        _ = try await raw(path: "/drops/seen", method: "POST", body: try JSONEncoder().encode(["ring": ringId]))
    }

    /// The handle of someone whose drops have loaded, for opening their
    /// Lokips profile ("by @handle" passes only the user id).
    static func handle(forUserId id: String) -> String? { DropsHandles.handle(id) }

    // MARK: Requests

    private func send<T: Decodable>(path: String) async throws -> T {
        try JSONDecoder().decode(T.self, from: try await raw(path: path, method: "GET"))
    }

    private func raw(path: String, method: String, body: Data? = nil) async throws -> Data {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = method
        if let token = await token() { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        request.httpBody = body
        let (data, response) = try await URLSession.shared.data(for: request)
        try Self.check(response)
        return data
    }

    /// Multipart from a file on disk, so a 200 MB video is never held in memory.
    private func upload<T: Decodable>(
        path: String, fields: [(String, String)], fileField: String, file: URL, filename: String, mime: String
    ) async throws -> T {
        let boundary = "Lokips-\(UUID().uuidString)"
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = "POST"
        request.timeoutInterval = 600
        if let token = await token() { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let body = FileManager.default.temporaryDirectory.appendingPathComponent("upload-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: body) }
        try await Task.detached(priority: .userInitiated) {
            try Self.writeMultipart(to: body, boundary: boundary, fields: fields, fileField: fileField,
                                    file: file, filename: filename, mime: mime)
        }.value
        let (data, response) = try await URLSession.shared.upload(for: request, fromFile: body)
        try Self.check(response)
        return try JSONDecoder().decode(T.self, from: data)
    }

    private static func writeMultipart(
        to body: URL, boundary: String, fields: [(String, String)], fileField: String,
        file: URL, filename: String, mime: String
    ) throws {
        FileManager.default.createFile(atPath: body.path, contents: nil)
        let out = try FileHandle(forWritingTo: body)
        defer { try? out.close() }
        func write(_ s: String) throws { try out.write(contentsOf: Data(s.utf8)) }
        for (name, value) in fields {
            try write("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n")
        }
        try write("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(fileField)\"; filename=\"\(filename)\"\r\n")
        try write("Content-Type: \(mime)\r\n\r\n")
        let input = try FileHandle(forReadingFrom: file)
        defer { try? input.close() }
        while let chunk = try input.read(upToCount: 1 << 20), !chunk.isEmpty {
            try out.write(contentsOf: chunk)
        }
        try write("\r\n--\(boundary)--\r\n")
    }

    private static func check(_ response: URLResponse) throws {
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
    }

    private static func isJPEG(_ url: URL) -> Bool {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return false }
        defer { try? handle.close() }
        return (try? handle.read(upToCount: 3)) == Data([0xFF, 0xD8, 0xFF])
    }

    // MARK: Server JSON → Models.swift

    /// An absolute URL as is; a `/`-relative one against the API's origin.
    func absoluteURL(_ raw: String?) -> URL? {
        guard let raw, !raw.isEmpty else { return nil }
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") { return URL(string: raw) }
        guard raw.hasPrefix("/"), var origin = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else { return nil }
        origin.path = ""
        origin.query = nil
        return origin.url.flatMap { URL(string: raw, relativeTo: $0)?.absoluteURL }
    }

    func segment(_ d: DropWire) -> DropSegment? {
        guard let url = absoluteURL(d.mediaUrl), let kind = DropKind(rawValue: d.kind) else { return nil }
        let start = d.startSec ?? 0
        var end = d.endSec ?? 0
        // A photo the server keeps as 0–0 plays for the first length, not 1 second.
        if kind == .photo, end <= start { end = start + Double(DropRules.photoSeconds[0]) }
        return DropSegment(
            id: d.id, kind: kind, mediaURL: url, start: start, end: end,
            postedAt: Date(timeIntervalSince1970: d.postedAt / 1000),
            authorId: d.authorId, authorName: d.authorName, authorHandle: d.authorHandle,
            eventId: d.eventId, isMine: d.isMine
        )
    }

    func person(_ p: PersonWire) -> DropPerson {
        DropPerson(id: p.id, name: p.name, handle: p.handle, avatarURL: absoluteURL(p.avatar),
                   segments: p.segments.compactMap(segment), unseen: p.unseen)
    }

    func event(_ e: EventWire) -> DropEvent {
        DropEvent(id: e.id, name: e.name, coverURL: absoluteURL(e.coverUrl), location: e.location, hours: e.hours,
                  createdAt: Date(timeIntervalSince1970: e.createdAt / 1000), ownerId: e.ownerId,
                  segments: e.segments.compactMap(segment), unseen: e.unseen)
    }

    struct DropWire: Decodable {
        var id: String
        var kind: String
        var mediaUrl: String
        var startSec: Double?
        var endSec: Double?
        var postedAt: Double
        var authorId: String
        var authorName: String
        var authorHandle: String
        var eventId: String?
        var isMine: Bool
    }

    struct PersonWire: Decodable {
        var id: String
        var name: String
        var handle: String
        var avatar: String?
        var segments: [DropWire]
        var unseen: Bool
    }

    struct EventWire: Decodable {
        var id: String
        var name: String
        var coverUrl: String?
        var location: String
        var hours: Int
        var createdAt: Double
        var ownerId: String
        var segments: [DropWire]
        var unseen: Bool
        struct Envelope: Decodable { var event: EventWire }
    }

    struct PeopleWire: Decodable { var people: [PersonWire] }
    struct EventsWire: Decodable { var events: [EventWire] }
    struct DropsWire: Decodable { var drops: [DropWire] }
}

/// User id → handle for everyone whose drops have loaded.
private enum DropsHandles {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var handles: [String: String] = [:]

    static func remember(_ feed: DropsFeed) {
        let segments = feed.mine + feed.people.flatMap(\.segments) + feed.events.flatMap(\.segments)
        lock.withLock {
            for person in feed.people { handles[person.id] = person.handle }
            for s in segments { handles[s.authorId] = s.authorHandle }
        }
    }

    static func handle(_ id: String) -> String? { lock.withLock { handles[id] } }
}
