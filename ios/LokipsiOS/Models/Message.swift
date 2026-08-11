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
    /// Tombstoned by "delete for everyone" — shown as "This message was deleted".
    var deletedForEveryone: Bool = false
    /// Local-only (never decoded/encoded): the send failed (e.g. recipient
    /// blocked me) — red "!" on the bubble.
    var sendFailed: Bool = false

    /// File-style attachment. The actual file lives in `mediaUrl` (uploaded
    /// via /uploads); `name` + `size` are metadata for the bubble preview.
    struct DocumentAttachment: Codable, Hashable, Sendable {
        let name: String
        let size: Int
    }

    enum CodingKeys: String, CodingKey {
        case id, conversationId, senderId, body, mediaUrl, document, replyTo
        case createdAt, readAt, deletedForEveryone
        // `sendFailed` is intentionally absent — client-only flag.
    }
}

extension Message {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        conversationId = try c.decode(String.self, forKey: .conversationId)
        senderId = try c.decode(String.self, forKey: .senderId)
        body = try c.decodeIfPresent(String.self, forKey: .body) ?? ""
        mediaUrl = try c.decodeIfPresent(String.self, forKey: .mediaUrl)
        document = try c.decodeIfPresent(DocumentAttachment.self, forKey: .document)
        replyTo = try c.decodeIfPresent(String.self, forKey: .replyTo)
        createdAt = try c.decode(Int64.self, forKey: .createdAt)
        readAt = try c.decodeIfPresent(Int64.self, forKey: .readAt)
        deletedForEveryone = try c.decodeIfPresent(Bool.self, forKey: .deletedForEveryone) ?? false
        sendFailed = false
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
    /// Everyone in the thread — lets a brand-new chat title its header before
    /// the conversation has landed in the inbox cache. Participant stubs carry
    /// `lastDeliveredAt`, the "delivered" watermark for messages sent to them.
    var participants: [UserStub] = []

    enum CodingKeys: String, CodingKey {
        case messages, nextCursor, participants
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        messages = try c.decode([Message].self, forKey: .messages)
        nextCursor = try c.decodeIfPresent(String.self, forKey: .nextCursor)
        participants = try c.decodeIfPresent([UserStub].self, forKey: .participants) ?? []
    }
}

struct MessageEnvelope: Decodable {
    let message: Message
}

/// Body for the delete-message endpoint: scope is "me" or "everyone".
struct DeleteMessageBody: Encodable {
    let scope: String
}

/// Body for POST /conversations/:id/messages.
struct SendMessagePayload: Encodable {
    var body: String = ""
    var mediaUrl: String?
    var document: Message.DocumentAttachment?
    var replyTo: String?
}
