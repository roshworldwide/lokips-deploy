import Foundation

struct MessageService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    func conversations() async throws -> [Conversation] {
        let env = try await client.request(
            Endpoint(path: "/conversations", method: .GET),
            as: ConversationListEnvelope.self
        )
        return env.conversations
    }

    func findOrCreate(targetUserId: String) async throws -> String {
        struct Body: Encodable { let targetUserId: String }
        let response = try await client.request(
            Endpoint(
                path: "/conversations",
                method: .POST,
                body: Body(targetUserId: targetUserId)
            ),
            as: FindOrCreateConversationResponse.self
        )
        return response.conversationId
    }

    func messages(in conversationId: String, cursor: String? = nil, limit: Int = 50)
        async throws -> (messages: [Message], nextCursor: String?)
    {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages",
                method: .GET,
                query: query
            ),
            as: MessageListEnvelope.self
        )
        return (env.messages, env.nextCursor)
    }

    /// The Send video / Send post "Search people" list (§4), keyset-paginated.
    ///
    /// Pass `cursor` from the previous page's `nextCursor` to load more. A nil
    /// `nextCursor` back means the end of the list. Changing `q` invalidates the
    /// cursor — the result set is different, so start a fresh scroll rather than
    /// carrying the old position, or the server rejects it.
    func shareRecipients(q: String? = nil, cursor: String? = nil, limit: Int = 20)
        async throws -> (recipients: [ShareRecipient], nextCursor: String?)
    {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        let term = q?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let term, !term.isEmpty { query.append(.init(name: "q", value: term)) }
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(path: "/share-recipients", method: .GET, query: query),
            as: ShareRecipientsEnvelope.self
        )
        return (env.recipients, env.nextCursor)
    }

    func send(in conversationId: String, _ payload: SendMessagePayload) async throws -> Message {
        let env = try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages",
                method: .POST,
                body: payload
            ),
            as: MessageEnvelope.self
        )
        return env.message
    }

    func thread(in conversationId: String, cursor: String? = nil, limit: Int = 50)
        async throws -> (messages: [Message], nextCursor: String?, participants: [UserStub])
    {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        let env = try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages",
                method: .GET,
                query: query
            ),
            as: MessageListEnvelope.self
        )
        return (env.messages, env.nextCursor, env.participants)
    }

    func deleteMessage(conversationId: String, messageId: String, scope: String) async throws {
        try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages/\(messageId)/delete",
                method: .POST,
                body: DeleteMessageBody(scope: scope)
            )
        )
    }

    func markRead(_ conversationId: String) async throws {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/read", method: .POST)
        )
    }
}
