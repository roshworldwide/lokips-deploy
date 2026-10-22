import AVFoundation
import Foundation

/// `DropsRepository` on the Lokips API (`/drops`, backend routes/drops.routes.ts).
/// The server's shapes are translated here and nowhere else: `mediaUrl` /
/// `coverUrl` / `avatar` (absolute, or `/`-relative to the API origin),
/// `startSec`/`endSec`, and times in epoch milliseconds.
struct LokipsDropsRepository: DropsRepository {
    let client: HTTPClient
    let apiBaseURL: URL

    init(client: HTTPClient = .shared, apiBaseURL: URL = BuildConfig.apiBaseURL) {
        self.client = client
        self.apiBaseURL = apiBaseURL
    }

    // MARK: Loads

    func loadPeople() async throws -> [DropPerson] {
        let env = try await client.request(Endpoint(path: "/drops/people", method: .GET), as: PeopleEnvelope.self)
        return env.people.map { person($0) }
    }

    func loadEvents() async throws -> [DropEvent] {
        let env = try await client.request(Endpoint(path: "/drops/events", method: .GET), as: EventsEnvelope.self)
        return env.events.map { event($0) }
    }

    func loadMine() async throws -> [DropSegment] {
        let env = try await client.request(Endpoint(path: "/drops/mine", method: .GET), as: DropsEnvelope.self)
        return env.drops.compactMap { segment($0) }
    }

    func loadViewers(segmentId: String) async throws -> [DropViewer] {
        let env = try await client.request(Endpoint(path: "/drops/\(segmentId)/viewers", method: .GET), as: ViewersEnvelope.self)
        return env.viewers.map {
            DropViewer(id: $0.id, name: $0.name, handle: $0.handle, avatarURL: $0.avatar.flatMap(absoluteURL),
                       liked: $0.liked, viewedAt: Self.date($0.viewedAt))
        }
    }

    func loadReplies(segmentId: String) async throws -> [DropReply] {
        let env = try await client.request(Endpoint(path: "/drops/\(segmentId)/replies", method: .GET), as: RepliesEnvelope.self)
        return env.replies.map {
            DropReply(id: $0.id, segmentId: $0.segmentId, authorName: $0.authorName, text: $0.text, createdAt: Self.date($0.createdAt))
        }
    }

    // MARK: Writes

    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("cover-\(UUID().uuidString).jpg")
        try coverJPEG.write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        let env = try await client.uploadMultipartFile(
            path: "drops/events",
            fields: [("name", name), ("location", location), ("hours", String(hours))],
            fileField: "cover", fileURL: file, filename: "cover.jpg", mime: "image/jpeg",
            as: EventEnvelope.self
        )
        return event(env.event)
    }

    func deleteEvent(id: String) async throws {
        try await client.request(Endpoint(path: "/drops/events/\(id)", method: .DELETE))
    }

    func postDrop(fileURL: URL, kind: DropMediaKind, eventId: String?) async throws -> [DropSegment] {
        var fields: [(String, String)] = []
        if let eventId { fields.append(("eventId", eventId)) }
        let filename: String
        let mime: String
        switch kind {
        case .photo:
            // The composer has already made it a JPEG (the server takes JPEG photos only).
            filename = "drop.jpg"
            mime = "image/jpeg"
        case .video:
            let ext = fileURL.pathExtension.lowercased()
            // .mov and .mp4 are what the server takes (plus .webm); an .m4v is the same ISO file.
            let sent = ext == "mov" ? "mov" : (ext == "webm" ? "webm" : "mp4")
            filename = "drop.\(sent)"
            mime = sent == "mov" ? "video/quicktime" : (sent == "webm" ? "video/webm" : "video/mp4")
            // The server has no demuxer: the length decides how many 59-second drops it makes.
            if let seconds = try? await AVURLAsset(url: fileURL).load(.duration).seconds, seconds.isFinite, seconds > 0 {
                fields.append(("duration", String(format: "%.3f", seconds)))
            }
        }
        let env = try await client.uploadMultipartFile(
            path: "drops", fields: fields, fileField: "file", fileURL: fileURL, filename: filename, mime: mime,
            as: DropsEnvelope.self
        )
        return env.drops.compactMap { segment($0) }
    }

    func deleteDrop(id: String, eventId: String?) async throws {
        try await client.request(Endpoint(path: "/drops/\(id)", method: .DELETE))
    }

    func sendReply(segmentId: String, text: String) async throws {
        struct Body: Encodable { let text: String }
        try await client.request(Endpoint(path: "/drops/\(segmentId)/replies", method: .POST, body: Body(text: text)))
    }

    func setLiked(segmentId: String, liked: Bool) async throws {
        struct Body: Encodable { let liked: Bool }
        try await client.request(Endpoint(path: "/drops/\(segmentId)/like", method: .POST, body: Body(liked: liked)))
    }

    /// `ringId` is a person's id or `event:<id>`, as the server takes it.
    func markSeen(ringId: String) async throws {
        struct Body: Encodable { let ring: String }
        try await client.request(Endpoint(path: "/drops/seen", method: .POST, body: Body(ring: ringId)))
    }

    // MARK: Translation

    /// An absolute URL as is; a `/`-relative one (local storage) against the API's origin.
    func absoluteURL(_ raw: String) -> URL? {
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") { return URL(string: raw) }
        guard raw.hasPrefix("/"), var parts = URLComponents(url: apiBaseURL, resolvingAgainstBaseURL: false) else { return nil }
        parts.path = ""
        parts.query = nil
        return parts.url.flatMap { URL(string: raw, relativeTo: $0)?.absoluteURL }
    }

    static func date(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }

    func segment(_ d: DropDTO) -> DropSegment? {
        guard let url = absoluteURL(d.mediaUrl), let kind = DropMediaKind(rawValue: d.kind) else { return nil }
        return DropSegment(
            id: d.id, kind: kind, mediaURL: url, start: d.startSec ?? 0, end: d.endSec ?? 0,
            postedAt: Self.date(d.postedAt), authorId: d.authorId, authorName: d.authorName,
            authorHandle: d.authorHandle, eventId: d.eventId, isMine: d.isMine,
            isLiked: d.isLiked ?? false, canReply: d.canReply ?? !d.isMine,
            likeCount: d.likeCount, viewCount: d.viewCount
        )
    }

    func person(_ p: PersonDTO) -> DropPerson {
        DropPerson(id: p.id, name: p.name, handle: p.handle, avatarURL: p.avatar.flatMap(absoluteURL),
                   segments: p.segments.compactMap { segment($0) }, unseen: p.unseen)
    }

    func event(_ e: EventDTO) -> DropEvent {
        DropEvent(id: e.id, name: e.name, coverURL: absoluteURL(e.coverUrl), location: e.location, hours: e.hours,
                  createdAt: Self.date(e.createdAt), ownerId: e.ownerId,
                  segments: e.segments.compactMap { segment($0) }, unseen: e.unseen)
    }

    // MARK: Wire shapes

    struct DropDTO: Decodable {
        let id: String
        let kind: String
        let mediaUrl: String
        let startSec: Double?
        let endSec: Double?
        let postedAt: Double
        let authorId: String
        let authorName: String
        let authorHandle: String
        let eventId: String?
        let isMine: Bool
        let isLiked: Bool?
        let canReply: Bool?
        let likeCount: Int?
        let viewCount: Int?
    }

    struct PersonDTO: Decodable {
        let id: String
        let name: String
        let handle: String
        let avatar: String?
        let segments: [DropDTO]
        let unseen: Bool
    }

    struct EventDTO: Decodable {
        let id: String
        let name: String
        let coverUrl: String
        let location: String
        let hours: Int
        let createdAt: Double
        let ownerId: String
        let segments: [DropDTO]
        let unseen: Bool
    }

    struct ViewerDTO: Decodable {
        let id: String
        let name: String
        let handle: String
        let avatar: String?
        let liked: Bool
        let viewedAt: Double
    }

    struct ReplyDTO: Decodable {
        let id: String
        let segmentId: String
        let authorName: String
        let text: String
        let createdAt: Double
    }

    struct DropsEnvelope: Decodable { let drops: [DropDTO] }
    struct PeopleEnvelope: Decodable { let people: [PersonDTO] }
    struct EventsEnvelope: Decodable { let events: [EventDTO] }
    struct EventEnvelope: Decodable { let event: EventDTO }
    struct ViewersEnvelope: Decodable { let viewers: [ViewerDTO] }
    struct RepliesEnvelope: Decodable { let replies: [ReplyDTO] }
}
