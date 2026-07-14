import Foundation

/// One DM thread. Mirrors the conversation row returned by GET /conversations
/// (already decorated with `participants`, `lastMessage`, and per-user
/// `unreadCount`).
struct Conversation: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let createdAt: Int64
    let lastMessageAt: Int64?
    var unreadCount: Int
    var participants: [UserStub]
    var lastMessage: Preview?

    /// Slimmer last-message preview used by the inbox row. The full message
    /// object lives in the conversation's messages thread.
    struct Preview: Codable, Hashable, Sendable {
        var body: String
        var senderId: String
        var createdAt: Int64
    }
}

extension Conversation {
    /// Returns the other participant from the viewer's perspective.
    /// 1:1 conversations only have two participants; the model still
    /// represents this as an array so group DMs can land later without
    /// a schema migration.
    func other(currentUserId: String) -> UserStub? {
        participants.first(where: { $0.id != currentUserId })
    }
}

/// Envelope wrapper for GET /conversations.
struct ConversationListEnvelope: Decodable {
    let conversations: [Conversation]
}

/// Response from POST /conversations { targetUserId }.
/// Backend returns 200 + created:false if the conversation already
/// existed; 201 + created:true if newly created.
struct FindOrCreateConversationResponse: Decodable {
    let conversationId: String
    let created: Bool
}
