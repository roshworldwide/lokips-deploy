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

    static func text(
        body: String,
        mediaUrl: String?,
        sharedPostId: String?,
        sharedPostIsVideo: Bool,
        documentName: String? = nil,
        deletedForEveryone: Bool = false
    ) -> String {
        if deletedForEveryone { return deleted }
        if !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return body }
        if sharedPostId != nil { return sharedPostIsVideo ? sharedClip : sharedPost }
        if let documentName { return "📎 \(documentName)" }
        if mediaUrl != nil { return photo }
        return ""
    }
}
