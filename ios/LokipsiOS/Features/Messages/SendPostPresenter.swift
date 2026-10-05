import CoreGraphics
import SwiftUI

/// What the Send video / Send post screen is opened on.
struct SendPostRequest: Identifiable, Equatable {
    let id = UUID()
    let postId: String
    /// The post's first media item: the photo, or the clip itself.
    let mediaURL: URL?
    let isVideo: Bool
    let authorName: String
    let authorHandle: String
    let authorAvatar: String?
    /// The media's shape when the post carries it (`mediaMeta`); else the
    /// preview measures the media as it loads.
    var mediaAspect: CGFloat?

    init(postId: String, mediaURL: URL?, isVideo: Bool, authorName: String,
         authorHandle: String, authorAvatar: String?, mediaAspect: CGFloat? = nil) {
        self.postId = postId
        self.mediaURL = mediaURL
        self.isVideo = isVideo
        self.authorName = authorName
        self.authorHandle = authorHandle
        self.authorAvatar = authorAvatar
        self.mediaAspect = mediaAspect
    }

    init(post: Post) {
        self.init(
            postId: post.id,
            mediaURL: post.heroMediaURL,
            isVideo: post.isVideoPost,
            authorName: post.authorName,
            authorHandle: post.authorHandle,
            authorAvatar: post.authorAvatar,
            mediaAspect: post.mediaMeta.first.flatMap { $0 }?.aspect
        )
    }
}

/// The one owner of the Send screen (Blank 67 B6 / P-c): every Share control
/// on a media post — feed, profile, search, saved and hashtag cards, the post
/// page, the Clips player — asks here, and `MainTabView` presents the sheet.
///
/// It used to be a `.sheet` on each card's actions bar. A trip to WhatsApp and
/// back then closed it with everything picked: coming back from the background
/// brings a new Social feed (`FeedStore.newFeedDue`), whose rows are rebuilt
/// (`.id(feedRound)`), and the card that owned the sheet went with them.
/// MainTabView lives as long as the session, so the sheet does too.
///
/// While it's up every other video holds still (`VideoOverlay`), and plays on
/// once it closes.
@Observable
@MainActor
final class SendPostPresenter {
    static let shared = SendPostPresenter()

    /// The open Send screen; set back to nil when it closes.
    var request: SendPostRequest?

    /// The confirmation to show once the sheet has gone ("Sent"). Shown from
    /// the sheet it rode away with it, half read, and the app's own toast host
    /// lies under the sheet until then.
    @ObservationIgnored private var confirmation: String?
    /// The request whose sheet is (or was last) on screen.
    @ObservationIgnored private var shownId: UUID?

    func present(_ request: SendPostRequest) {
        // A second Share while one is open (a double tap) keeps the first.
        guard self.request == nil else { return }
        VideoOverlay.begin()
        self.request = request
    }

    /// The sheet for `request` is on screen (its content appeared).
    func didShow(_ request: SendPostRequest) {
        shownId = request.id
    }

    /// The Send screen is about to close after a send that reached everyone.
    func confirmOnClose(_ message: String) {
        confirmation = message
    }

    /// The sheet is gone (`onDismiss`).
    ///
    /// SwiftUI sets `request` back to nil as the sheet starts to close, but
    /// `onDismiss` only comes once it has slid away. A Share tapped in between
    /// is already in `request` — a different one from the sheet that closed —
    /// and SwiftUI presents it next, so it must be left alone: clearing it
    /// closed the new screen as it opened, and ending the overlay let every
    /// video play under it.
    func didDismiss() {
        if let queued = request, queued.id != shownId {
            // The next Send screen is on its way; it keeps the overlay.
        } else {
            request = nil
            VideoOverlay.end()
        }
        if let message = confirmation {
            confirmation = nil
            ToastCenter.shared.show(message, systemImage: "paperplane.fill")
        }
    }

    /// Signed out or switched account with the sheet up: drop it, so the next
    /// session doesn't open on someone else's share.
    func reset() {
        request = nil
        confirmation = nil
        VideoOverlay.end()
    }
}
