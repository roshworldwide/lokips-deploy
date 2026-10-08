import Foundation

/// `/opinions/*` — L.Topics and anonymous opinions (backend
/// `routes/opinions.routes.ts`, the truth for every shape here; web
/// `lib/api/opinions.ts` and Android `OpinionRepository` are the other two
/// clients). An opinion only ever comes back with its author's pseudonymous
/// opinion ID, never an account; `isMine` / `myVote` / `isSaved` are the
/// viewer's own state. Keep any new call that way.
struct OpinionsService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    struct TopicPage: Decodable, Sendable {
        let topics: [Topic]
        let nextCursor: String?
    }

    /// One page of a thread, best first. `nextCursor` is an offset (the order
    /// is the live vote score); `focus` is the opinion asked for with `?focus=`,
    /// sent even when it isn't on this page.
    struct ThreadPage: Decodable, Sendable {
        let topic: Topic
        let opinions: [Opinion]
        let nextCursor: String?
        let focus: Opinion?
    }

    /// "My Opinions": the viewer's own opinion ID and handle, then their
    /// opinions newest first (each carrying its topic).
    struct MinePage: Decodable, Sendable {
        let opinionId: String?
        let handle: String?
        let opinions: [Opinion]
        let nextCursor: String?
    }

    /// Saved → Opinions: saved L.Topics and saved opinions, newest save first
    /// (100 of each, no cursor). Opinions carry their topic.
    struct SavedPage: Decodable, Sendable {
        let topics: [Topic]
        let opinions: [Opinion]

        private enum CodingKeys: String, CodingKey { case topics, opinions }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            topics = try c.decodeIfPresent([Topic].self, forKey: .topics) ?? []
            opinions = try c.decodeIfPresent([Opinion].self, forKey: .opinions) ?? []
        }
    }

    /// Fresh view totals for the ids that still exist.
    struct ViewCounts: Decodable, Sendable {
        let topics: [String: Int]
        let opinions: [String: Int]

        private enum CodingKeys: String, CodingKey { case topics, opinions }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            topics = try c.decodeIfPresent([String: Int].self, forKey: .topics) ?? [:]
            opinions = try c.decodeIfPresent([String: Int].self, forKey: .opinions) ?? [:]
        }
    }

    /// The API caps one `POST /opinions/views` at this many of each.
    static let maxTopicViews = 50
    static let maxOpinionViews = 100

    // MARK: - Topics

    /// Every topic, newest first (keyset-paged) — or, given `userId`, the ones
    /// that account created (a profile's L.Topics). There is no "featured" flag.
    func topics(userId: String? = nil, cursor: String? = nil, limit: Int? = nil) async throws -> TopicPage {
        var query: [URLQueryItem] = []
        if let userId { query.append(.init(name: "userId", value: userId)) }
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        if let limit { query.append(.init(name: "limit", value: String(limit))) }
        return try await client.request(
            Endpoint(path: "/opinions/topics", method: .GET, query: query),
            as: TopicPage.self
        )
    }

    /// The Create a Topic form's live "already exists" check.
    func slugAvailable(_ slug: String) async throws -> Bool {
        struct R: Decodable { let available: Bool }
        return try await client.request(
            Endpoint(path: "/opinions/slug-available", method: .GET, query: [.init(name: "slug", value: slug)]),
            as: R.self
        ).available
    }

    /// 409 (`APIError.conflict`) when the name is taken, in any case.
    func createTopic(slug: String, description: String, logo: String?) async throws -> Topic {
        struct Body: Encodable { let slug: String; let description: String; let logo: String? }
        struct R: Decodable { let topic: Topic }
        return try await client.request(
            Endpoint(path: "/opinions/topics", method: .POST, body: Body(slug: slug, description: description, logo: logo)),
            as: R.self
        ).topic
    }

    func thread(_ idOrSlug: String, cursor: String? = nil, focus: String? = nil) async throws -> ThreadPage {
        var query: [URLQueryItem] = []
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        if let focus { query.append(.init(name: "focus", value: focus)) }
        return try await client.request(
            Endpoint(path: "/opinions/topics/\(idOrSlug)", method: .GET, query: query),
            as: ThreadPage.self
        )
    }

    /// Creator only (403 otherwise): the topic and every opinion in it.
    func deleteTopic(_ idOrSlug: String) async throws {
        _ = try await client.request(
            Endpoint(path: "/opinions/topics/\(idOrSlug)", method: .DELETE),
            as: EmptyResponse.self
        )
    }

    func saveTopic(_ idOrSlug: String, saved: Bool) async throws {
        _ = try await client.request(
            Endpoint(path: "/opinions/topics/\(idOrSlug)/save", method: .POST, body: SaveBody(saved: saved)),
            as: EmptyResponse.self
        )
    }

    // MARK: - Opinions

    /// `avatarSeed` picks the anonymous "bt" mark's colour (letters, digits, `-`).
    func postOpinion(topicId: String, text: String, avatarSeed: String) async throws -> Opinion {
        struct Body: Encodable { let text: String; let avatarSeed: String }
        struct R: Decodable { let opinion: Opinion }
        return try await client.request(
            Endpoint(path: "/opinions/topics/\(topicId)/opinions", method: .POST,
                     body: Body(text: text, avatarSeed: avatarSeed)),
            as: R.self
        ).opinion
    }

    func mine(cursor: String? = nil) async throws -> MinePage {
        try await client.request(
            Endpoint(path: "/opinions/me", method: .GET, query: cursor.map { [.init(name: "cursor", value: $0)] } ?? []),
            as: MinePage.self
        )
    }

    func saved() async throws -> SavedPage {
        try await client.request(Endpoint(path: "/opinions/saved", method: .GET), as: SavedPage.self)
    }

    /// Sets the viewer's one vote — `nil` clears it. The server doesn't toggle,
    /// so a retried request is harmless. Returns the opinion's fresh counts.
    func vote(_ id: String, dir: VoteDir?) async throws -> Opinion {
        struct R: Decodable { let opinion: Opinion }
        return try await client.request(
            Endpoint(path: "/opinions/\(id)/vote", method: .POST, body: VoteBody(dir: dir)),
            as: R.self
        ).opinion
    }

    func saveOpinion(_ id: String, saved: Bool) async throws {
        _ = try await client.request(
            Endpoint(path: "/opinions/\(id)/save", method: .POST, body: SaveBody(saved: saved)),
            as: EmptyResponse.self
        )
    }

    /// What scrolled into view. The server counts one view per viewer per hour.
    func recordViews(topicIds: [String], opinionIds: [String]) async throws -> ViewCounts {
        struct Body: Encodable { let topicIds: [String]; let opinionIds: [String] }
        return try await client.request(
            Endpoint(path: "/opinions/views", method: .POST, body: Body(topicIds: topicIds, opinionIds: opinionIds)),
            as: ViewCounts.self
        )
    }

    /// The author only (403 otherwise).
    func deleteOpinion(_ id: String) async throws {
        _ = try await client.request(Endpoint(path: "/opinions/\(id)", method: .DELETE), as: EmptyResponse.self)
    }

    /// Idempotent per reporter.
    func report(_ id: String, reason: String) async throws {
        struct Body: Encodable { let reason: String }
        _ = try await client.request(
            Endpoint(path: "/opinions/\(id)/report", method: .POST, body: Body(reason: reason)),
            as: EmptyResponse.self
        )
    }
}

private struct SaveBody: Encodable {
    let saved: Bool
}

/// `{"dir": "up" | "down" | null}` — null written out, as web sends it (the
/// server reads a missing `dir` as null too).
private struct VoteBody: Encodable {
    let dir: VoteDir?

    private enum CodingKeys: String, CodingKey { case dir }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(dir, forKey: .dir)
    }
}
