import Foundation

/// The newest page of the inbox's latest chats, fetched while the inbox is on
/// screen, so a chat opens on its messages — with their photos and clip stills
/// already loading — instead of a spinner and then rows that stay blank while
/// their media comes in (2026-10-24). `ConversationView` shows the page at
/// once and its own load replaces it.
///
/// Fetching a thread stamps the viewer's `last_delivered_at` on the server
/// (the sender's "delivered" tick), never `read_at`: read stays the chat's own
/// `markRead` when it's opened. Delivered is true here — the messages did
/// reach this device.
///
/// In memory only, keyed by account and chat, so a switched account never
/// opens on another's copy.
@MainActor
enum ThreadPrefetch {
    struct Page {
        let messages: [Message]
        let nextCursor: String?
        let participants: [UserStub]
    }

    /// How many of the inbox's top chats are fetched ahead.
    static let chats = 10

    private static var pages: [String: Page] = [:]
    private static var inFlight = false

    static func page(viewerId: String, conversationId: String) -> Page? {
        pages[key(viewerId, conversationId)]
    }

    static func store(_ page: Page, viewerId: String, conversationId: String) {
        pages[key(viewerId, conversationId)] = page
    }

    /// Fetches the top `chats` conversations one after another (not all at
    /// once, so the inbox's own requests and photos aren't queued behind
    /// them), then warms each page's media.
    static func warm(_ conversationIds: [String], viewerId: String) {
        guard !inFlight, !viewerId.isEmpty, !conversationIds.isEmpty else { return }
        inFlight = true
        let ids = Array(conversationIds.prefix(chats))
        Task {
            defer { inFlight = false }
            let service = MessageService()
            for id in ids {
                guard let page = try? await service.thread(in: id, limit: 50) else { continue }
                store(Page(messages: page.messages, nextCursor: page.nextCursor, participants: page.participants),
                      viewerId: viewerId, conversationId: id)
                warmMedia(page.messages)
            }
        }
    }

    /// Photos through the image pipeline; a shared clip only its still
    /// (`PosterFrameCache`: header and first frame) — never a video file
    /// itself, which the image pipeline would download whole (Blank 75).
    private static func warmMedia(_ messages: [Message]) {
        var photos: [URL] = []
        var clips: [URL] = []
        for m in messages where !m.deletedForEveryone {
            if let s = m.mediaUrl, let url = URL(string: s) {
                if MediaTypeRule.isVideo(mediaType: nil, firstMediaURL: s) { clips.append(url) } else { photos.append(url) }
            }
            if let post = m.sharedPost, let url = post.firstMediaURL {
                if post.isVideo { clips.append(url) } else { photos.append(url) }
            }
            if let avatar = m.sharedPost?.author?.avatar, let url = URL(string: avatar) { photos.append(url) }
        }
        ImagePrefetch.warm(photos)
        for url in clips.suffix(6) {
            Task { _ = await PosterFrameCache.image(for: url) }
        }
    }

    private static func key(_ viewerId: String, _ conversationId: String) -> String {
        "\(viewerId)|\(conversationId)"
    }
}
