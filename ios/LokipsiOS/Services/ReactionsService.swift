import Foundation

/// Setting and clearing a reaction (C2).
///
/// The spec's paths are `/v1/messages/{id}/reaction`; this API keeps every
/// message under its conversation, as `docs/messages-api.md` records for the
/// composer's routes, so these follow the same shape.
struct ReactionsService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    private struct Body: Encodable { let emoji: String }
    private struct Envelope: Decodable {
        var reactions: [MessageReaction] = []

        enum CodingKeys: String, CodingKey { case reactions }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            reactions = try LenientArray<MessageReaction>
                .decode(from: c, forKey: .reactions, label: "reaction")
        }
    }

    /// Sets the viewer's reaction, replacing whatever they had. Idempotent:
    /// the same emoji twice changes nothing.
    func set(conversationId: String, messageId: String, emoji: String) async throws -> [MessageReaction] {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/messages/\(messageId)/reaction",
                     method: .PUT, body: Body(emoji: emoji)),
            as: Envelope.self
        ).reactions
    }

    func clear(conversationId: String, messageId: String) async throws -> [MessageReaction] {
        try await client.request(
            Endpoint(path: "/conversations/\(conversationId)/messages/\(messageId)/reaction",
                     method: .DELETE),
            as: Envelope.self
        ).reactions
    }
}
