import CoreGraphics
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
    /// Migration 049. Both are additive — a client built before the share
    /// feature simply ignores them.
    ///
    /// The pair is deliberately independent: `sharedPostId` stays set while
    /// `sharedPost` comes back nil once the viewer can no longer open the post
    /// (deleted, unpublished, its author gone, a block either way), which is how
    /// the card tells "never shared" from "no longer available".
    var sharedPostId: String?
    var sharedPost: SharedPost?

    struct DocumentAttachment: Codable, Hashable, Sendable {
        let name: String
        let size: Int
    }

    /// The hydrated post behind an inbox share card.
    struct SharedPost: Codable, Hashable, Sendable {
        let id: String
        var media: [String] = []
        var mediaType: String?
        var content: String = ""
        var author: Author?
        /// Parallel to `media` (migration 050): each item's `{width, height,
        /// duration?}`, nil where unknown. `[]` from a server that doesn't send
        /// it yet — the card then measures the media as it loads.
        var mediaMeta: [MediaDimensions?] = []

        enum CodingKeys: String, CodingKey { case id, media, mediaType, content, author, mediaMeta }

        struct Author: Codable, Hashable, Sendable {
            let id: String
            var username: String = ""
            var name: String = ""
            var avatar: String?

            enum CodingKeys: String, CodingKey { case id, username, name, avatar }

            init(id: String, username: String = "", name: String = "", avatar: String? = nil) {
                self.id = id
                self.username = username
                self.name = name
                self.avatar = avatar
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(String.self, forKey: .id)
                username = (try? c.decodeIfPresent(String.self, forKey: .username)) ?? ""
                name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? ""
                avatar = try? c.decodeIfPresent(String.self, forKey: .avatar)
            }
        }

        init(id: String, media: [String] = [], mediaType: String? = nil, content: String = "",
             author: Author? = nil, mediaMeta: [MediaDimensions?] = []) {
            self.id = id
            self.media = media
            self.mediaType = mediaType
            self.content = content
            self.author = author
            self.mediaMeta = mediaMeta
        }

        /// Lenient on purpose: a field this card can do without must never fail
        /// the whole thread's decode.
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            media = (try? c.decodeIfPresent([String].self, forKey: .media)) ?? []
            mediaType = try? c.decodeIfPresent(String.self, forKey: .mediaType)
            content = (try? c.decodeIfPresent(String.self, forKey: .content)) ?? ""
            author = try? c.decodeIfPresent(Author.self, forKey: .author)
            mediaMeta = LenientMediaDimensions.decodeArray(from: c, forKey: .mediaMeta)
        }

        /// `mediaType`, or for a post from before it existed, the media URL's
        /// extension (`MediaTypeRule`). Only video gets the play button and the
        /// Clips player.
        var isVideo: Bool { MediaTypeRule.isVideo(mediaType: mediaType, firstMediaURL: media.first) }
        var firstMediaURL: URL? { media.first.flatMap(URL.init(string:)) }
        /// A text-only post is drawn as a compact text card, not a media box.
        var hasMedia: Bool { firstMediaURL != nil }
        /// The first item's shape when the server sent it, clamped for the card.
        var knownAspect: CGFloat? { mediaMeta.first.flatMap { $0 }?.aspect }
    }

    enum CodingKeys: String, CodingKey {
        case id, conversationId, senderId, body, mediaUrl, document, replyTo
        case createdAt, readAt, deletedForEveryone
        case sharedPostId, sharedPost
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
        sharedPostId = try c.decodeIfPresent(String.self, forKey: .sharedPostId)
        // A card the app can't read degrades to "no longer available" rather
        // than failing the whole thread.
        sharedPost = try? c.decodeIfPresent(SharedPost.self, forKey: .sharedPost)
        sendFailed = false
    }
}

extension Message {
    func isMine(currentUserId: String) -> Bool {
        senderId == currentUserId
    }

    /// One line for the reply chips — the same rule as the inbox row.
    var preview: String {
        MessagePreviewLabel.text(
            body: body,
            mediaUrl: mediaUrl,
            sharedPostId: sharedPostId,
            sharedPostIsVideo: sharedPost?.isVideo == true,
            documentName: document?.name,
            deletedForEveryone: deletedForEveryone
        )
    }

    /// A photo sent in the chat — never a document, whose file also rides in
    /// `mediaUrl` (drawing it as an image showed a grey box).
    var photoURL: URL? {
        guard !deletedForEveryone, document == nil else { return nil }
        return mediaUrl.flatMap(URL.init(string:))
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
    /// Share a post into the thread (migration 049). The optional `body` rides
    /// along as the sender's note, which the chat renders as a normal bubble
    /// ABOVE the card rather than as a caption inside it.
    var sharedPostId: String?
}
