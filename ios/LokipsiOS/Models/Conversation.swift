import Foundation

struct Conversation: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let createdAt: Int64
    let lastMessageAt: Int64?
    var unreadCount: Int
    var participants: [UserStub]
    var lastMessage: Preview?

    struct Preview: Codable, Hashable, Sendable {
        var body: String
        var senderId: String
        var createdAt: Int64
    }
}

extension Conversation {
    func other(currentUserId: String) -> UserStub? {
        participants.first(where: { $0.id != currentUserId })
    }
}

struct ConversationListEnvelope: Decodable {
    let conversations: [Conversation]
}

struct FindOrCreateConversationResponse: Decodable {
    let conversationId: String
    let created: Bool
}
