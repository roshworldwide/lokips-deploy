import Foundation

struct Conversation: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let createdAt: Int64
    let lastMessageAt: Int64?
    var unreadCount: Int
    var participants: [UserStub]
    var lastMessage: Preview?

    /// `lastMessage` in `GET /conversations` — enough to label the inbox row.
    struct Preview: Codable, Hashable, Sendable {
        var body: String
        var senderId: String
        var createdAt: Int64
        /// Additive (2026-10-04 and Blank 67), all optional so an older server
        /// still decodes: what a body-less message is. `sharedPostMediaType` is
        /// the shared post's type ("video", "image"), null when the viewer can't
        /// open it; `documentName` names a file. A message deleted for everyone
        /// comes with an empty body and every one of these null.
        var mediaUrl: String?
        var sharedPostId: String?
        var sharedPostMediaType: String?
        var deletedForEveryone: Bool = false
        var documentName: String?

        enum CodingKeys: String, CodingKey {
            case body, senderId, createdAt
            case mediaUrl, sharedPostId, sharedPostMediaType, deletedForEveryone, documentName
        }

        init(body: String, senderId: String, createdAt: Int64, mediaUrl: String? = nil,
             sharedPostId: String? = nil, sharedPostMediaType: String? = nil,
             deletedForEveryone: Bool = false, documentName: String? = nil) {
            self.body = body
            self.senderId = senderId
            self.createdAt = createdAt
            self.mediaUrl = mediaUrl
            self.sharedPostId = sharedPostId
            self.sharedPostMediaType = sharedPostMediaType
            self.deletedForEveryone = deletedForEveryone
            self.documentName = documentName
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            body = try c.decodeIfPresent(String.self, forKey: .body) ?? ""
            senderId = try c.decode(String.self, forKey: .senderId)
            createdAt = try c.decode(Int64.self, forKey: .createdAt)
            mediaUrl = try? c.decodeIfPresent(String.self, forKey: .mediaUrl)
            sharedPostId = try? c.decodeIfPresent(String.self, forKey: .sharedPostId)
            sharedPostMediaType = try? c.decodeIfPresent(String.self, forKey: .sharedPostMediaType)
            deletedForEveryone = (try? c.decodeIfPresent(Bool.self, forKey: .deletedForEveryone)) ?? false
            documentName = try? c.decodeIfPresent(String.self, forKey: .documentName)
        }

        /// The row's line, without the "You: " prefix (`MessagePreviewLabel`).
        /// Nothing to say at all — only an older server's body-less message —
        /// keeps the old "📷 Photo" guess.
        var label: String {
            let text = MessagePreviewLabel.text(
                body: body,
                mediaUrl: mediaUrl,
                sharedPostId: sharedPostId,
                sharedPostIsVideo: sharedPostMediaType?.lowercased() == "video",
                documentName: documentName,
                deletedForEveryone: deletedForEveryone
            )
            return text.isEmpty ? MessagePreviewLabel.photo : text
        }

        /// The inbox row's line: "You: " before the viewer's own messages.
        func inboxLine(viewerId: String) -> String {
            (senderId == viewerId ? MessagePreviewLabel.ownPrefix : "") + label
        }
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
