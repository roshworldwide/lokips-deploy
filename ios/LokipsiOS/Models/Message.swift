import Foundation

struct Message: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let conversationId: String
    let senderId: String
    var body: String
    var mediaUrl: String?
    var document: DocumentAttachment?
    var replyTo: String?
    let createdAt: Int64
    var readAt: Int64?
    var deletedForEveryone: Bool = false
    var sendFailed: Bool = false

    struct DocumentAttachment: Codable, Hashable, Sendable {
        let name: String
        let size: Int
    }

    enum CodingKeys: String, CodingKey {
        case id, conversationId, senderId, body, mediaUrl, document, replyTo
        case createdAt, readAt, deletedForEveryone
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
    func isMine(currentUserId: String) -> Bool {
        senderId == currentUserId
    }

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

struct DeleteMessageBody: Encodable {
    let scope: String
}

struct SendMessagePayload: Encodable {
    var body: String = ""
    var mediaUrl: String?
    var document: Message.DocumentAttachment?
    var replyTo: String?
}
