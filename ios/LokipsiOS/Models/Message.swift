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

    // MARK: Composer v2 (C2)
    //
    // Additive and all optional: the server does not send any of them yet
    // (`docs/messages-api.md`), so a message from today's backend decodes
    // exactly as it did before and `kind` is inferred from its shape.

    /// The UUID the device made when the message was created, so a retry can
    /// never send it twice. Echoed back by the server.
    var clientId: String?
    /// The server's own `type`. Nil from a backend that doesn't send one —
    /// read `kind`, never this.
    var type: MessageKind?
    /// What a build released before this change shows instead of the bubble.
    var fallbackText: String?
    var voice: VoiceInfo?
    var file: FileInfo?
    var poll: PollInfo?
    var dropMention: DropMentionInfo?
    /// Who reacted with what, computed for the viewer (C2). Empty from a
    /// server that doesn't send them.
    var reactions: [MessageReaction] = []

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
        case clientId, type, fallbackText, voice, file, poll, dropMention, reactions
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
        // Every composer-v2 block is read with `try?`: a block this build
        // can't make sense of degrades that one message, never the thread.
        clientId = try? c.decodeIfPresent(String.self, forKey: .clientId)
        type = try? c.decodeIfPresent(MessageKind.self, forKey: .type)
        fallbackText = try? c.decodeIfPresent(String.self, forKey: .fallbackText)
        voice = try? c.decodeIfPresent(VoiceInfo.self, forKey: .voice)
        file = try? c.decodeIfPresent(FileInfo.self, forKey: .file)
        poll = try? c.decodeIfPresent(PollInfo.self, forKey: .poll)
        dropMention = try? c.decodeIfPresent(DropMentionInfo.self, forKey: .dropMention)
        reactions = (try? c.decodeIfPresent([MessageReaction].self, forKey: .reactions)).flatMap { $0 } ?? []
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
            deletedForEveryone: deletedForEveryone,
            kind: type,
            voiceDurationSec: voice?.durationSec,
            fileName: file?.name,
            pollQuestion: poll?.question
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
    /// The request flags as of this page (see `Conversation`); nil from an
    /// older server.
    var pendingRequest: Bool?
    var incomingRequest: Bool?
    /// Who else is typing or recording right now (A7). Empty from an older server.
    var activity: [ChatActivity] = []

    enum CodingKeys: String, CodingKey {
        case messages, nextCursor, participants, pendingRequest, incomingRequest, activity
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        // Each element on its own: one message this build can't read must
        // never drop the rest of the conversation (B1). `LenientArray` logs
        // what it skipped in debug builds.
        messages = try LenientArray<Message>.decode(from: c, forKey: .messages, label: "message")
        nextCursor = try c.decodeIfPresent(String.self, forKey: .nextCursor)
        participants = try c.decodeIfPresent([UserStub].self, forKey: .participants) ?? []
        pendingRequest = try? c.decodeIfPresent(Bool.self, forKey: .pendingRequest)
        incomingRequest = try? c.decodeIfPresent(Bool.self, forKey: .incomingRequest)
        // A state this build doesn't know is skipped, never a failed thread.
        activity = c.contains(.activity)
            ? ((try? LenientArray<ChatActivity>.decode(from: c, forKey: .activity, label: "activity")) ?? [])
            : []
    }
}

/// One entry of the thread's `activity`: someone else in the chat is typing
/// or recording a voice message (`POST …/activity`, read back for a few
/// seconds after their app last said so).
struct ChatActivity: Decodable, Hashable, Sendable {
    enum State: String, Decodable, Sendable {
        case typing, recording
    }

    let userId: String
    let state: State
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

// MARK: - Composer v2

extension Message {
    /// What this message is.
    ///
    /// The server's `type` wins. Without one — every message from today's
    /// backend — it is read off the shape of what arrived, which is exactly
    /// how `ConversationView` has always decided what to draw:
    /// a `document` is a file, a `mediaUrl` is a photo or a video by its
    /// extension, anything else is text. A shared post keeps its own card and
    /// is deliberately not one of these kinds.
    var kind: MessageKind {
        if let type { return type }
        if dropMention != nil { return .dropMention }
        if poll != nil { return .poll }
        if voice != nil { return .voice }
        if file != nil || document != nil { return .file }
        if let mediaUrl {
            return MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: mediaUrl) ? .video : .image
        }
        return .text
    }

    /// A kind this build can't draw, or a GIF while the flag is off: the A12
    /// line, with `fallbackText` under it when the server sent one.
    var needsNewerApp: Bool {
        switch kind {
        case .unknown: return true
        case .gif: return !MessagesFeatureFlags.gif
        default: return false
        }
    }

    /// The caption of a photo, video or file, and the words of a text
    /// message. Null for voice and polls, per C2 — the chat reads `body`,
    /// which is where this backend keeps it.
    var caption: String { body }

    /// Still on its way up, so the retry line and the Cancel item apply.
    var isPending: Bool { id.hasPrefix("tmp-") }
}

extension Message {
    /// A locally made message, shown the instant it is created and replaced by
    /// the server's copy when the send lands. `clientId` is what makes the
    /// retry safe: the same one twice is the same message (C6).
    static func optimistic(
        clientId: String,
        conversationId: String,
        senderId: String,
        kind: MessageKind,
        body: String = "",
        mediaUrl: String? = nil,
        replyTo: String? = nil,
        voice: VoiceInfo? = nil,
        file: FileInfo? = nil,
        poll: PollInfo? = nil
    ) -> Message {
        var m = Message(
            id: "tmp-\(clientId)",
            conversationId: conversationId,
            senderId: senderId,
            body: body,
            mediaUrl: mediaUrl,
            document: nil,
            replyTo: replyTo,
            createdAt: Int64(Date().timeIntervalSince1970 * 1000),
            readAt: nil
        )
        m.clientId = clientId
        m.type = kind
        m.voice = voice
        m.file = file
        m.poll = poll
        return m
    }
}
