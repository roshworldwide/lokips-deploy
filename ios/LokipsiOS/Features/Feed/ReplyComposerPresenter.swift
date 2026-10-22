import SwiftUI
import UIKit

/// What the reply composer is opened on, and how its reply is posted.
struct ReplyComposerRequest: Identifiable {
    let id = UUID()
    let target: ReplyComposerTarget
    /// Posts the reply; true when it landed, and the sheet then closes. The
    /// feed calls the reply service itself; the post page routes through its
    /// optimistic insert so the thread and its counters update in place.
    let onSubmit: @MainActor (String) async -> Bool
}

/// The one owner of the reply composer (Blank 74): every Reply — a feed,
/// profile, search, saved or hashtag card, the post page's own, a reply row,
/// a reply page's — asks here, and `MainTabView` presents the sheet, as
/// `SendPostPresenter` does for Send.
///
/// It used to be a `.sheet` on each card and on each reply row: rows of lazy
/// stacks, which are rebuilt or recycled while the composer is up — a new
/// feed after a trip away (`.id(feedRound)`), the post page reflowing as the
/// keyboard rose, a reply arriving. The row went and the composer with it, or
/// came back presenting it again: the reply sheet opening at the wrong
/// height, jumping when the keyboard came up and behaving differently on
/// every close and reopen. MainTabView lives as long as the session, so the
/// sheet does too.
@Observable
@MainActor
final class ReplyComposerPresenter {
    static let shared = ReplyComposerPresenter()

    /// The open composer; set back to nil when it closes.
    var request: ReplyComposerRequest?

    func present(_ target: ReplyComposerTarget, onSubmit: @escaping @MainActor (String) async -> Bool) {
        // A second tap while one is open (a double tap) keeps the first.
        guard request == nil else { return }
        // The screen underneath puts its keyboard away first (the post page's
        // own reply field), so only the composer's comes up.
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        request = ReplyComposerRequest(target: target, onSubmit: onSubmit)
    }

    /// Signed out or switched account with the sheet up: drop it.
    func reset() {
        request = nil
    }
}
