import Foundation

/// The composer-v2 calls (Part C), mapped onto this backend's existing
/// Messages API.
///
/// The spec writes its paths as `/v1/messages/{id}/…`. This API keeps every
/// message under its conversation (`/conversations/{id}/messages/{messageId}`)
/// and that is the style kept here — see `docs/messages-api.md` for the full
/// field-by-field mapping, and `docs/messages-backend-todo.md` for the parts
/// the server doesn't answer yet.
struct MessageComposerService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    // MARK: - C3 Uploads

    struct UploadTicket: Decodable, Sendable {
        let mediaId: String
        let upload: Upload?
        let multipart: Multipart?

        struct Upload: Decodable, Sendable {
            let method: String
            let url: String
            var headers: [String: String] = [:]

            enum CodingKeys: String, CodingKey { case method, url, headers }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                method = (try? c.decodeIfPresent(String.self, forKey: .method)) ?? "PUT"
                url = try c.decode(String.self, forKey: .url)
                headers = (try? c.decodeIfPresent([String: String].self, forKey: .headers)).flatMap { $0 } ?? [:]
            }
        }

        /// Over 50 MB the server answers with a multipart upload instead.
        struct Multipart: Decodable, Sendable {
            let uploadId: String
            let parts: [Part]
            let completeUrl: String?

            struct Part: Decodable, Sendable {
                let partNumber: Int
                let url: String
                let sizeBytes: Int?
            }
        }
    }

    struct UploadRequest: Encodable, Sendable {
        let conversationId: String
        /// `image | video | voice | file`
        let kind: String
        let contentType: String
        let sizeBytes: Int
        /// Required for files; at most 200 characters, path characters removed.
        var name: String?
    }

    /// `POST /messages/uploads` (C3). Throws `.notFound` on a server that
    /// hasn't got the route — the upload queue then falls back to the
    /// multipart `/uploads` this app has always used.
    func requestUpload(_ body: UploadRequest) async throws -> UploadTicket {
        try await client.request(
            Endpoint(path: "/messages/uploads", method: .POST, body: body),
            as: UploadTicket.self
        )
    }

    // MARK: - C6 Sending

    /// One send body that satisfies both contracts at once.
    ///
    /// The new fields (`clientId`, `type`, `mediaIds`, `poll`, `voice`) are
    /// what C6 asks for. The old ones (`body`, `mediaUrl`, `document`) are
    /// what this backend reads today, filled in wherever the new message has
    /// an honest equivalent — so a photo, a video or a file sent by this build
    /// lands as a real message on the server that is running right now, and
    /// as the richer shape on the one that comes later. A server ignores the
    /// half it doesn't know.
    struct SendBody: Encodable, Sendable {
        let clientId: String
        let type: String
        var text: String = ""
        var mediaIds: [String] = []
        var poll: NewPoll?
        var voice: NewVoice?
        var replyTo: String?

        // The mapping onto today's API.
        var body: String = ""
        var mediaUrl: String?
        var document: Message.DocumentAttachment?

        struct NewPoll: Encodable, Sendable {
            let question: String
            let options: [String]
            let multiple: Bool
        }

        /// The device's own measurements. The server takes the duration from
        /// its own probe (C4) and only checks the waveform.
        struct NewVoice: Encodable, Sendable {
            let durationSec: Double
            let waveform: [Int]
        }
    }

    /// `POST /conversations/{id}/messages` (C6). The same `clientId` twice
    /// returns the first message rather than making a second one — on a
    /// server that implements it. See the backend to-do.
    func send(conversationId: String, _ body: SendBody) async throws -> Message {
        let env = try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/messages", method: .POST, body: body),
            as: MessageEnvelope.self
        )
        return env.message
    }

    // MARK: - C7 Polls

    struct VoteBody: Encodable, Sendable {
        let optionIds: [String]
    }

    private struct PollEnvelope: Decodable {
        let poll: PollInfo
    }

    /// A vote replaces this caller's previous votes on the poll; an empty
    /// `optionIds` removes them.
    func vote(conversationId: String, messageId: String, optionIds: [String]) async throws -> PollInfo {
        let env = try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages/\(messageId)/poll/votes",
                method: .POST,
                body: VoteBody(optionIds: optionIds)
            ),
            as: PollEnvelope.self
        )
        return env.poll
    }

    struct VotersPage: Decodable, Sendable {
        var items: [Entry] = []
        var nextCursor: String?

        struct Entry: Decodable, Sendable, Identifiable {
            let user: PollInfo.Voter
            var votedAt: String?
            var id: String { user.id }
        }

        enum CodingKeys: String, CodingKey { case items, nextCursor }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            items = try LenientArray<Entry>.decode(from: c, forKey: .items, label: "voter")
            nextCursor = try? c.decodeIfPresent(String.self, forKey: .nextCursor)
        }
    }

    func voters(conversationId: String, messageId: String, optionId: String, cursor: String? = nil)
        async throws -> VotersPage
    {
        var query = [URLQueryItem(name: "optionId", value: optionId)]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        return try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages/\(messageId)/poll/votes",
                method: .GET,
                query: query
            ),
            as: VotersPage.self
        )
    }

    /// Only the sender can end a poll; anyone else gets 403.
    func closePoll(conversationId: String, messageId: String) async throws -> PollInfo {
        let env = try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages/\(messageId)/poll/close",
                method: .POST,
                body: EmptyBody()
            ),
            as: PollEnvelope.self
        )
        return env.poll
    }

    /// One message, with an up-to-date poll block. The app's 2 s thread poll
    /// already refreshes open polls, so this is only used when a single card
    /// needs settling on its own.
    func message(conversationId: String, messageId: String) async throws -> Message {
        let env = try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/messages/\(messageId)", method: .GET),
            as: MessageEnvelope.self
        )
        return env.message
    }

    // MARK: - C5 File download

    /// The URL a file is actually fetched from. The endpoint answers 302 to a
    /// signed URL; `URLSession` follows it, so the app downloads from here
    /// directly and reads 409 / 410 off the failure.
    func fileDownloadURL(conversationId: String, messageId: String) -> URL {
        BuildConfig.apiBaseURL
            .appendingPathComponent("conversations/\(conversationId)/messages/\(messageId)/file")
    }
}
