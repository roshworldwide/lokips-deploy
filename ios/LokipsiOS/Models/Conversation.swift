import Foundation

struct Conversation: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let createdAt: Int64
    let lastMessageAt: Int64?
    var unreadCount: Int
    var participants: [UserStub]
    var lastMessage: Preview?
    /// The viewer sent a message request that hasn't been accepted yet (A3):
    /// until it is, only text can be sent, and the server enforces it.
    /// Additive and optional — nil from a server before migration 063.
    var pendingRequest: Bool?
    /// The other side of it: someone sent the viewer a request they haven't
    /// answered. The chat shows Accept / Decline instead of the bar
    /// (`POST …/request/accept|decline`, migration 064). Optional, like the above.
    var incomingRequest: Bool?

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
        /// Composer v2 (A11): what the last message was, so the row can say
        /// "Voice message (0:12)", "File: …" or "Poll: …". All optional and
        /// all additive — today's backend sends none of them and the row
        /// reads exactly as it did (`docs/messages-api.md`).
        var type: MessageKind?
        var voiceDurationSec: Double?
        var fileName: String?
        var pollQuestion: String?
        /// Who made the clip or post that was shared, so the row can read
        /// "Sent a clip by @riya" (A1 / C4). Additive and optional: without
        /// it the row falls back to the author-less line A1 already defines
        /// for an unavailable author.
        var shared: Shared?
        /// The mentioned person's handle, so the author's own row can read
        /// "You mentioned @riya in your drop".
        var dropMention: DropMentionPreview?

        struct Shared: Codable, Hashable, Sendable {
            /// `clip` or `post`.
            var kind: String = "post"
            var authorHandle: String?
            var available: Bool = true

            var isClip: Bool { kind.lowercased() == "clip" }

            enum CodingKeys: String, CodingKey { case kind, authorHandle, available }

            init(kind: String = "post", authorHandle: String? = nil, available: Bool = true) {
                self.kind = kind
                self.authorHandle = authorHandle
                self.available = available
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                kind = (try? c.decodeIfPresent(String.self, forKey: .kind)) ?? "post"
                authorHandle = try? c.decodeIfPresent(String.self, forKey: .authorHandle)
                available = (try? c.decodeIfPresent(Bool.self, forKey: .available)) ?? true
            }
        }

        struct DropMentionPreview: Codable, Hashable, Sendable {
            var mentionedHandle: String?

            enum CodingKeys: String, CodingKey { case mentionedHandle }

            init(mentionedHandle: String? = nil) { self.mentionedHandle = mentionedHandle }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                mentionedHandle = try? c.decodeIfPresent(String.self, forKey: .mentionedHandle)
            }
        }

        enum CodingKeys: String, CodingKey {
            case body, senderId, createdAt
            case mediaUrl, sharedPostId, sharedPostMediaType, deletedForEveryone, documentName
            case type, voiceDurationSec, fileName, pollQuestion
            case shared, dropMention
        }

        init(body: String, senderId: String, createdAt: Int64, mediaUrl: String? = nil,
             sharedPostId: String? = nil, sharedPostMediaType: String? = nil,
             deletedForEveryone: Bool = false, documentName: String? = nil,
             type: MessageKind? = nil, voiceDurationSec: Double? = nil,
             fileName: String? = nil, pollQuestion: String? = nil,
             shared: Shared? = nil, dropMention: DropMentionPreview? = nil) {
            self.shared = shared
            self.dropMention = dropMention
            self.type = type
            self.voiceDurationSec = voiceDurationSec
            self.fileName = fileName
            self.pollQuestion = pollQuestion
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
            type = try? c.decodeIfPresent(MessageKind.self, forKey: .type)
            voiceDurationSec = try? c.decodeIfPresent(Double.self, forKey: .voiceDurationSec)
            fileName = try? c.decodeIfPresent(String.self, forKey: .fileName)
            pollQuestion = try? c.decodeIfPresent(String.self, forKey: .pollQuestion)
            shared = try? c.decodeIfPresent(Shared.self, forKey: .shared)
            dropMention = try? c.decodeIfPresent(DropMentionPreview.self, forKey: .dropMention)
        }

        /// The row's line, without the "You: " prefix (`MessagePreviewLabel`).
        /// Nothing to say at all — only an older server's body-less message —
        /// keeps the old "📷 Photo" guess.
        ///
        /// Shared clips and posts and drop mentions do NOT come through here:
        /// their whole line, prefix included, is `conversationPreview` (A1).
        var label: String {
            let text = MessagePreviewLabel.text(
                body: body,
                mediaUrl: mediaUrl,
                sharedPostId: sharedPostId,
                sharedPostIsVideo: sharedPostMediaType?.lowercased() == "video",
                documentName: documentName,
                deletedForEveryone: deletedForEveryone,
                kind: type,
                voiceDurationSec: voiceDurationSec,
                fileName: fileName,
                pollQuestion: pollQuestion
            )
            return text.isEmpty ? MessagePreviewLabel.photo : text
        }

        /// The inbox row's line.
        ///
        /// A1's rule for shared clips and posts and for drop mentions, which
        /// write their own prefix; everything else keeps today's line with
        /// "You: " in front of the viewer's own messages.
        func inboxLine(viewerId: String, isGroup: Bool = false,
                       senderFirstName: String? = nil) -> String {
            guard MessagesFeatureFlags.sharePreviewsV2 else {
                return (senderId == viewerId ? MessagePreviewLabel.ownPrefix : "") + label
            }
            return MessagePreviewLabel.conversationPreview(
                self, meId: viewerId, isGroup: isGroup, senderFirstName: senderFirstName
            )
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
