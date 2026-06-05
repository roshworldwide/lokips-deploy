import Foundation

/// One message in a conversation. Mirrors `messages` row.
struct Message: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let conversationId: String
    let senderId: String
    var body: String
    var mediaUrl: String?
    var document: DocumentAttachment?
    var replyTo: String?   // ID of the message being quoted
    let createdAt: Int64
    var readAt: Int64?

    /// File-style attachment. The actual file lives in `mediaUrl` (uploaded
    /// via /uploads); `name` + `size` are metadata for the bubble preview.
    struct DocumentAttachment: Codable, Hashable, Sendable {
        let name: String
        let size: Int
    }
}

extension Message {
    /// True if the viewer authored this message — used for right-vs-left
    /// alignment in the conversation thread.
    func isMine(currentUserId: String) -> Bool {
        senderId == currentUserId
    }

    /// Approximate one-line preview for inbox rows / quoted-reply chips.
    var preview: String {
        if !body.isEmpty { return body }
        if mediaUrl != nil { return "📷 Photo" }
        if let doc = document { return "📎 \(doc.name)" }
        return ""
    }
}

struct MessageListEnvelope: Decodable {
    let messages: [Message]
    let nextCursor: String?
}

struct MessageEnvelope: Decodable {
    let message: Message
}

/// Body for POST /conversations/:id/messages.
struct SendMessagePayload: Encodable {
    var body: String = ""
    var mediaUrl: String?
    var document: Message.DocumentAttachment?
    var replyTo: String?
}
