import Foundation

struct MessageService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    /// GET /conversations — the inbox list.
    func conversations() async throws -> [Conversation] {
        let env = try await client.request(
            Endpoint(path: "/conversations", method: .GET),
            as: ConversationListEnvelope.self
        )
        return env.conversations
    }

    /// POST /conversations { targetUserId }. Returns the conversation id
    /// (existing or new). Backend status differentiates 200 vs 201 but the
    /// shape is identical so we don't surface that to callers.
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

    /// GET /conversations/:id/messages — paginated. Backend returns
    /// `messages` in ascending order (oldest first) inside each page.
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

    /// POST /conversations/:id/messages.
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

    /// GET /conversations/:id/messages with the full envelope — one page of
    /// the thread PLUS that conversation's participants (their stubs carry
    /// `lastDeliveredAt`, the delivered watermark). Lets a brand-new chat
    /// title its header before the conversation is in the inbox cache.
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

    /// POST /conversations/:id/messages/:messageId/delete — delete a message
    /// for me only (`scope: "me"`) or tombstone it for everyone
    /// (`scope: "everyone"`, sender-only).
    func deleteMessage(conversationId: String, messageId: String, scope: String) async throws {
        try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages/\(messageId)/delete",
                method: .POST,
                body: DeleteMessageBody(scope: scope)
            )
        )
    }

    /// POST /conversations/:id/read. Zeros the viewer's `unread_count` and
    /// stamps `read_at` on every message in the thread from other senders.
    func markRead(_ conversationId: String) async throws {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/read", method: .POST)
        )
    }
}
