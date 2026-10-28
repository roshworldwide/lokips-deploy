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

    /// Shares a post into a thread, with the sender's optional note. Any 2xx
    /// means it was delivered — the reply is read as `EmptyResponse`, so a
    /// message shape this build can't decode can never turn a delivered share
    /// into a "couldn't send" (the status is still checked, which the no-result
    /// `request(_:)` doesn't do). The server re-checks that the recipient still
    /// accepts messages (403 `NotAcceptingMessages`) and that both people can
    /// open the post (404 `PostUnavailable`), even inside an existing thread.
    func share(postId: String, note: String, in conversationId: String) async throws {
        _ = try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages",
                method: .POST,
                body: SendMessagePayload(body: note, sharedPostId: postId)
            ),
            as: EmptyResponse.self
        )
    }

    /// A page of the thread: `messages`, `nextCursor` and `participants`, plus
    /// the request flags and who is typing (`MessageListEnvelope`).
    func thread(in conversationId: String, cursor: String? = nil, limit: Int = 50)
        async throws -> MessageListEnvelope
    {
        var query: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        return try await client.request(
            Endpoint(
                path: "/conversations/\(conversationId)/messages",
                method: .GET,
                query: query
            ),
            as: MessageListEnvelope.self
        )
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

    /// A3 — answer a message request sent to the viewer. Accepting lets the
    /// sender send more than text; declining takes the chat out of the inbox
    /// until they write again, without telling them. 409 when there is no
    /// request to answer.
    func acceptRequest(_ conversationId: String) async throws {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/request/accept", method: .POST)
        )
    }

    func declineRequest(_ conversationId: String) async throws {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/request/decline", method: .POST)
        )
    }

    /// A7 — what the viewer is doing in the chat: `typing`, `recording` or
    /// `idle`. Repeated while it lasts (`ChatActivityReporter`).
    func setActivity(_ conversationId: String, state: String) async throws {
        struct Body: Encodable { let state: String }
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/activity", method: .POST, body: Body(state: state))
        )
    }

    func markRead(_ conversationId: String) async throws {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/read", method: .POST)
        )
    }
}
