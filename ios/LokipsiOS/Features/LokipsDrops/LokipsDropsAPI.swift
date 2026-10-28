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
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int, meta: DropPostMeta?) async throws -> [DropSegment]
    /// The same, with the drop's text and stickers (DropStickers.swift).
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int, meta: DropPostMeta?,
                  stickers: [DropSticker]) async throws -> [DropSegment]
    func deleteDrop(id: String, eventId: String?) async throws
    func sendReply(segmentId: String, text: String) async throws
    func setLiked(segmentId: String, liked: Bool) async throws
    func markSeen(ringId: String) async throws

    // Mentions, reshares and opening one drop on its own. Each has a default
    // that answers "nothing", so a server without these routes behaves as a
    // server with no mentions rather than failing.
    func loadPerson(userId: String) async throws -> DropPerson?
    func loadDrop(id: String) async throws -> DropLookup?
    /// Reports the drop this segment belongs to (C2). Throws
    /// `DropReportError`. Follow and unfollow are **not** here: the viewer
    /// calls the app's own `FollowService`, as the profile does.
    func reportDrop(segmentId: String, reason: DropReportReason, details: String?,
                    eventId: String?, clientReportId: UUID) async throws -> DropReportResult
    func suggestedMentions() async throws -> [MentionCandidate]
    func searchMentions(query: String) async throws -> [MentionCandidate]
    /// Who saw this drop and who liked it — **own drops only**, which the
    /// server enforces. Empty from a backend that doesn't have the route.
    func viewers(segmentId: String) async throws -> [DropViewer]
    /// GIPHY stickers for the GIF tab, GET /drops/gifs: trending when `query`
    /// is blank, `offset` from the last page's `next`. `.off` from a server
    /// with no GIPHY key or no route; a throw is GIPHY not answering.
    func gifs(query: String, offset: Int) async throws -> DropGifPage
}

extension DropsServing {
    /// The call every existing caller already makes.
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int) async throws -> [DropSegment] {
        try await postDrop(fileURL: fileURL, kind: kind, eventId: eventId, seconds: seconds, meta: nil)
    }

    /// A service that doesn't take stickers posts the drop without them.
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int, meta: DropPostMeta?,
                  stickers: [DropSticker]) async throws -> [DropSegment] {
        try await postDrop(fileURL: fileURL, kind: kind, eventId: eventId, seconds: seconds, meta: meta)
    }

    func loadPerson(userId: String) async throws -> DropPerson? { nil }
    func loadDrop(id: String) async throws -> DropLookup? { nil }
    func reportDrop(segmentId: String, reason: DropReportReason, details: String?,
                    eventId: String?, clientReportId: UUID) async throws -> DropReportResult {
        throw DropReportError.server
    }
    func suggestedMentions() async throws -> [MentionCandidate] { [] }
    func searchMentions(query: String) async throws -> [MentionCandidate] { [] }
    func viewers(segmentId: String) async throws -> [DropViewer] { [] }
    func gifs(query: String, offset: Int) async throws -> DropGifPage { .off }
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

    /// `seconds` is the photo's length on screen (15, 30, 45 or 60), sent as
    /// `duration`: the server keeps it as the photo's window (0–seconds). A
    /// server from before 2026-10-23 keeps 0–0, which `segment` plays for the
    /// first length.
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int,
                  meta: DropPostMeta? = nil) async throws -> [DropSegment] {
        try await postDrop(fileURL: fileURL, kind: kind, eventId: eventId, seconds: seconds,
                           meta: meta, stickers: [])
    }

    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int,
                  meta: DropPostMeta?, stickers: [DropSticker]) async throws -> [DropSegment] {
        var fields: [(String, String)] = []
        if let eventId, !eventId.isEmpty { fields.append(("eventId", eventId)) }
        // One more text field before the file, which is the order the server
        // reads them in. A server that doesn't know `meta` ignores it.
        if let meta, !meta.isEmpty,
           let json = try? JSONEncoder().encode(meta),
           let text = String(data: json, encoding: .utf8) {
            fields.append(("meta", text))
        }
        // Text and stickers, in the format Android sends and the server
        // checks (drops.routes.ts `Stickers`). Left out when there are none.
        if let text = DropSticker.field(stickers) {
            fields.append(("stickers", text))
        }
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

    /// One person's live drops, for the profile ring's "View drop" and for
    /// opening a drop the viewer couldn't otherwise reach.
    func loadPerson(userId: String) async throws -> DropPerson? {
        guard let wire: PersonWire.Envelope = try? await send(path: "/drops/people/\(userId)") else { return nil }
        return person(wire.person)
    }

    /// One drop, with whether the viewer may still see or reshare it.
    func loadDrop(id: String) async throws -> DropLookup? {
        guard let wire: DropLookupWire = try? await send(path: "/drops/\(id)") else { return nil }
        guard let segment = segment(wire.drop) else { return nil }
        return DropLookup(
            segment: segment,
            person: wire.person.map(person),
            event: wire.event.map(event),
            available: wire.available ?? true,
            canReshare: wire.canReshare ?? false
        )
    }

    func suggestedMentions() async throws -> [MentionCandidate] {
        let wire: MentionsWire = try await send(path: "/drops/mention-suggestions")
        return wire.people
    }

    func searchMentions(query: String) async throws -> [MentionCandidate] {
        let escaped = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        let wire: MentionsWire = try await send(path: "/drops/mention-suggestions?q=\(escaped)")
        return wire.people
    }

    /// Real query items: `appending(path:)` would escape a `?` into the path.
    /// A 404 is a server from before the route, which has no GIPHY: `.off`.
    func gifs(query: String, offset: Int) async throws -> DropGifPage {
        var items = [URLQueryItem(name: "offset", value: String(max(0, offset)))]
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if !q.isEmpty { items.append(URLQueryItem(name: "q", value: String(q.prefix(100)))) }
        var request = URLRequest(url: baseURL.appending(path: "/drops/gifs").appending(queryItems: items))
        request.timeoutInterval = 15
        if let token = await token() { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 404 { return .off }
        guard (200..<300).contains(status) else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(DropGifPage.self, from: data)
    }

    /// `POST /drops/{segmentId}/reports` (C2). The same `clientReportId` on
    /// a retry gets the first answer back, so a report never counts twice.
    func reportDrop(segmentId: String, reason: DropReportReason, details: String?,
                    eventId: String?, clientReportId: UUID) async throws -> DropReportResult {
        struct Body: Encodable {
            let clientReportId: String
            let reason: String
            let details: String?
            let eventId: String?
            let reasonsVersion: Int
        }
        let body = try JSONEncoder().encode(Body(
            clientReportId: clientReportId.uuidString,
            reason: reason.rawValue,
            details: details,
            eventId: eventId,
            reasonsVersion: DropReportRules.reasonsVersion
        ))
        // Its own request rather than `raw`: that helper throws one generic
        // error for every failure, and this call has to tell 429 from 404
        // from everything else (A4.3).
        var request = URLRequest(url: baseURL.appending(path: "/drops/\(segmentId)/reports"))
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token = await token() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = body
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let wire = try? JSONDecoder().decode(ReportWire.self, from: data)
            switch status {
            case 200, 201:
                return DropReportResult(alreadyReported: wire?.alreadyReported ?? false,
                                        hiddenSegmentIds: wire?.hiddenSegmentIds ?? [])
            case 404:
                throw DropReportError.notFound(hiddenSegmentIds: wire?.hiddenSegmentIds ?? [])
            case 429:
                throw DropReportError.rateLimited
            default:
                throw DropReportError.server
            }
        } catch let error as DropReportError {
            throw error
        } catch let error as URLError {
            switch error.code {
            case .notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotConnectToHost:
                throw DropReportError.offline
            default:
                throw DropReportError.server
            }
        } catch {
            throw DropReportError.server
        }
    }

    struct ReportWire: Decodable {
        var alreadyReported: Bool?
        var hiddenSegmentIds: [String]?
    }

    /// The handle of someone whose drops have loaded, for opening their
    /// Lokips profile ("by @handle" passes only the user id).
    static func handle(forUserId id: String) -> String? { DropsHandles.handle(id) }

    /// `GET /drops/:id/viewers`. One list for both sections of the activity
    /// sheet: a liker is a viewer with `liked` set, so the two counts come
    /// from the same rows and cannot disagree.
    func viewers(segmentId: String) async throws -> [DropViewer] {
        let wire: ViewersWire = try await send(path: "/drops/\(segmentId)/viewers")
        return wire.viewers.map {
            DropViewer(id: $0.id,
                       name: $0.name.isEmpty ? $0.handle : $0.name,
                       handle: $0.handle,
                       avatarURL: $0.avatar.flatMap(URL.init(string:)),
                       liked: $0.liked ?? false,
                       viewedAt: Date(timeIntervalSince1970: ($0.viewedAt ?? 0) / 1000))
        }
    }

    private struct ViewersWire: Decodable {
        struct Row: Decodable {
            let id: String
            let name: String
            let handle: String
            let avatar: String?
            let liked: Bool?
            let viewedAt: Double?

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(String.self, forKey: .id)
                name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
                handle = try c.decodeIfPresent(String.self, forKey: .handle) ?? ""
                avatar = try? c.decodeIfPresent(String.self, forKey: .avatar)
                liked = try? c.decodeIfPresent(Bool.self, forKey: .liked)
                viewedAt = try? c.decodeIfPresent(Double.self, forKey: .viewedAt)
            }
            enum CodingKeys: String, CodingKey { case id, name, handle, avatar, liked, viewedAt }
        }
        let viewers: [Row]

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            viewers = try c.decodeIfPresent([Row].self, forKey: .viewers) ?? []
        }
        enum CodingKeys: String, CodingKey { case viewers }
    }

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
        // Pulled out one at a time: all of it inline was more than the type
        // checker would take in one expression.
        let verified = d.authorIsVerified ?? false
        let plan = SubscriptionTier(raw: d.authorPlan)
        let mentions = (d.mentions ?? []).map { mention($0) }
        let reshared = d.reshare.map { reshare($0) }
        let poster = absoluteURL(d.posterUrl)
        let stickers = (d.stickers ?? []).compactMap(\.sticker)
        return DropSegment(
            id: d.id, kind: kind, mediaURL: url, start: start, end: end,
            postedAt: Date(timeIntervalSince1970: d.postedAt / 1000),
            authorId: d.authorId, authorName: d.authorName, authorHandle: d.authorHandle,
            eventId: d.eventId, isMine: d.isMine,
            authorIsVerified: verified, authorPlan: plan,
            mentions: mentions, reshare: reshared,
            color: d.color, posterURL: poster, stickers: stickers
        )
    }

    /// Avatar URLs come back relative to the API's origin, like every other
    /// media URL here, so they go through `absoluteURL` rather than straight
    /// into `URL(string:)`.
    func mention(_ m: MentionWire) -> DropMention {
        DropMention(userId: m.userId, handle: m.handle ?? "", name: m.name,
                    avatarURL: absoluteURL(m.avatarUrl),
                    isVerified: m.isVerified ?? false,
                    plan: m.plan.map(SubscriptionTier.init(raw:)) ?? .free,
                    x: m.x ?? 0.5, y: m.y ?? 0.5, scale: m.scale ?? 1, rotation: m.rotation ?? 0)
    }

    func reshare(_ r: ReshareWire) -> DropReshare {
        DropReshare(dropId: r.dropId, authorId: r.authorId ?? "", handle: r.handle ?? "",
                    name: r.name, avatarURL: absoluteURL(r.avatarUrl),
                    isVerified: r.isVerified ?? false,
                    plan: r.plan.map(SubscriptionTier.init(raw:)) ?? .free,
                    rect: NormalizedRect(x: r.rect?.x ?? 0.11, y: r.rect?.y ?? 0.11,
                                         w: r.rect?.w ?? 0.78, h: r.rect?.h ?? 0.78),
                    rotation: r.rotation ?? 0)
    }

    func person(_ p: PersonWire) -> DropPerson {
        DropPerson(id: p.id, name: p.name, handle: p.handle, avatarURL: absoluteURL(p.avatar),
                   segments: p.segments.compactMap(segment), unseen: p.unseen,
                   isVerified: p.isVerified ?? false,
                   plan: p.plan.map(SubscriptionTier.init(raw:)) ?? .free)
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
        var authorIsVerified: Bool?
        var authorPlan: String?
        // All optional: a server that has never heard of mentions sends none
        // of them and the drop decodes as it always did.
        var mentions: [MentionWire]?
        var reshare: ReshareWire?
        var color: String?
        var posterUrl: String?
        /// Text and stickers, from either app. One this build doesn't know is
        /// skipped, never the drop.
        var stickers: [LossyDropSticker]?
    }

    struct MentionWire: Decodable {
        var userId: String
        var handle: String?
        var name: String?
        var avatarUrl: String?
        var isVerified: Bool?
        var plan: String?
        var x: Double?
        var y: Double?
        var scale: Double?
        var rotation: Double?
    }

    struct ReshareWire: Decodable {
        var dropId: String
        var authorId: String?
        var handle: String?
        var name: String?
        var avatarUrl: String?
        var isVerified: Bool?
        var plan: String?
        var rect: RectWire?
        var rotation: Double?

        struct RectWire: Decodable { var x, y, w, h: Double }
    }

    struct DropLookupWire: Decodable {
        var drop: DropWire
        var person: PersonWire?
        var event: EventWire?
        var available: Bool?
        var canReshare: Bool?
    }

    struct MentionsWire: Decodable { var people: [MentionCandidate] }

    struct PersonWire: Decodable {
        var id: String
        var name: String
        var handle: String
        var avatar: String?
        var segments: [DropWire]
        var unseen: Bool
        var isVerified: Bool?
        var plan: String?
        struct Envelope: Decodable { var person: PersonWire }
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
