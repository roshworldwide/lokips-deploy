import Foundation

/// The ONE rule for summarising a message in a line (Blank 67 B1 / P-f) — the
/// inbox row (`Conversation.Preview.label`) and the reply chips
/// (`Message.preview`) used to carry separate copies. The inbox's called every
/// empty body "📷 Photo", so a clip shared without a note arrived as "photo
/// sent" on both sides. Web and Android use these exact strings.
///
/// Order: a message deleted for everyone says so; otherwise the sender's own
/// words win (the note on a share); only a body-less message gets a synthetic
/// label. A document is checked before `mediaUrl` because its file also rides in
/// `mediaUrl` — testing that first called every document a photo.
enum MessagePreviewLabel {
    static let deleted = "This message was deleted"
    static let sharedClip = "📹 Shared a clip"
    static let sharedPost = "Shared a post"
    static let photo = "📷 Photo"
    /// The viewer's own messages in the inbox.
    static let ownPrefix = "You: "
    /// A11, the composer-v2 kinds. No emoji: these are new strings, and the
    /// house rule for everything the composer added is plain text.
    ///
    /// They are reached only when the SERVER said what the message is
    /// (`Message.type`). A message from today's backend carries no type, its
    /// kind is inferred from its shape, and it keeps the older lines above —
    /// web and Android print those character for character, so changing them
    /// is a cross-client change, not an iOS one.
    static let gif = "GIF"
    static let video = "Video"
    static let plainPhoto = "Photo"

    static func text(
        body: String,
        mediaUrl: String?,
        sharedPostId: String?,
        sharedPostIsVideo: Bool,
        documentName: String? = nil,
        deletedForEveryone: Bool = false,
        /// The server's own `type`, never an inferred one — see `plainPhoto`.
        kind: MessageKind? = nil,
        voiceDurationSec: Double? = nil,
        fileName: String? = nil,
        pollQuestion: String? = nil
    ) -> String {
        if deletedForEveryone { return deleted }
        // A11: voice and poll have no words of their own, so they are read
        // before the body; a caption still wins for photo, video and file.
        switch kind {
        case .voice:
            return MessagesCopy.voicePreview(duration: VoiceInfo.durationLabel(voiceDurationSec ?? 0))
        case .poll:
            return MessagesCopy.pollPreview(question: pollQuestion ?? "")
        default:
            break
        }
        if !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return body }
        switch kind {
        case .file:
            if let fileName { return MessagesCopy.filePreview(name: fileName) }
        case .gif:
            return gif
        case .video:
            return video
        case .image:
            return plainPhoto
        default:
            break
        }
        if sharedPostId != nil { return sharedPostIsVideo ? sharedClip : sharedPost }
        if let documentName { return "📎 \(documentName)" }
        if mediaUrl != nil { return photo }
        return ""
    }

    /// The push body for a message of this kind (A11). It replaces the
    /// "Sent a photo" / "Sent a video" rule in Notifications v3 for the
    /// `message` type — the server composes the real push, so this is the
    /// client's copy of the same table, used where the app writes its own.
    static func pushBody(kind: MessageKind, body: String, pollQuestion: String? = nil) -> String {
        switch kind {
        case .text: return String(body.prefix(60))
        case .image: return "Sent a photo"
        case .video: return "Sent a video"
        case .voice: return "Sent a voice message"
        case .file: return "Sent a file"
        case .gif: return "Sent a GIF"
        case .dropMention: return "Mentioned you in their drop"
        case .poll:
            let line = "Sent a poll: \(pollQuestion ?? "")"
            return line.count <= 90 ? line : String(line.prefix(89)) + "…"
        case .unknown: return "Sent a message"
        }
    }
}


// MARK: - A1: the conversation list's line

extension MessagePreviewLabel {

    /// The whole second line of a conversation-list row, prefix included
    /// (`Lokips_Mentions_Previews_Ring_iOS.md` A1).
    ///
    /// Instagram's wording, with no icon and no emoji: a shared clip or post
    /// reads "Sent a clip by @riya", or "You: Sent a clip" when the viewer
    /// sent it. **The handle belongs to whoever made the clip**, not to
    /// whoever shared it — so a person sharing their own clip is still
    /// "by @their-own-handle".
    ///
    /// Everything that is not a share or a drop mention comes back exactly as
    /// the row shows it today, "You: " and all.
    static func conversationPreview(
        _ last: Conversation.Preview,
        meId: String,
        isGroup: Bool = false,
        senderFirstName: String? = nil
    ) -> String {
        let isMine = last.senderId == meId

        if last.deletedForEveryone {
            return (isMine ? ownPrefix : "") + deleted
        }

        if last.type == .dropMention || last.dropMention != nil {
            if isMine {
                let handle = last.dropMention?.mentionedHandle
                return handle.map { "You mentioned @\($0) in your drop" } ?? "You mentioned someone in your drop"
            }
            return "Mentioned you in their drop"
        }

        if let line = sharePreview(last, isMine: isMine, isGroup: isGroup,
                                   senderFirstName: senderFirstName) {
            return line
        }

        return (isMine ? ownPrefix : "") + last.label
    }

    /// The share rows of A1, or nil when the last message isn't one.
    private static func sharePreview(
        _ last: Conversation.Preview,
        isMine: Bool,
        isGroup: Bool,
        senderFirstName: String?
    ) -> String? {
        // A share is `shared` when the server sends it, or today's
        // `sharedPostId` + `sharedPostMediaType` when it doesn't.
        let isShare = last.shared != nil || last.sharedPostId != nil
        guard isShare else { return nil }
        // A note typed with the share is the sender's own words, and those
        // still win — the same order the rest of this file keeps.
        guard last.body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }

        let isClip = last.shared.map(\.isClip)
            ?? (last.sharedPostMediaType?.lowercased() == "video")
        let noun = isClip ? "clip" : "post"

        if isMine { return "\(ownPrefix)Sent a \(noun)" }

        // Unavailable, or a server that doesn't send the handle yet.
        let handle = (last.shared?.available ?? true) ? last.shared?.authorHandle : nil
        let by = handle.map { " by @\($0)" } ?? ""

        if isGroup, let first = senderFirstName, !first.isEmpty {
            return "\(first) sent a \(noun)\(by)"
        }
        return "Sent a \(noun)\(by)"
    }
}
