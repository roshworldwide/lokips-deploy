import Foundation

/// Private accounts v2 (`docs/private-accounts-ios.md`). A private account's
/// profile, posts, reposts and projects are public; only starting a chat with
/// it and seeing the people in its lists need an approved follow. The server
/// decides for each viewer and says so in `viewerCanMessage`,
/// `messageBlockReason` and `viewerCanSeeFollowLists`. All three are nil from
/// a server without `private_account_v2`, and then every rule here is exactly
/// what the app checked before.
///
/// This is the one place that decides what a profile lets the viewer do (B1).
struct ProfileAccess {
    let user: User
    /// The viewer's own profile.
    let isSelf: Bool
    /// The viewer is an approved follower, as the screen resolved it.
    let isFollowing: Bool

    /// True once the server sends the new fields (`private_account_v2` is on).
    var usesOpenPrivacy: Bool { user.viewerCanSeeFollowLists != nil }

    /// The envelope. Before: on every profile but your own.
    var canMessage: Bool {
        guard !isSelf else { return false }
        return user.viewerCanMessage ?? true
    }

    /// The people in the Followers and Following lists. Before: a public
    /// account's for anyone, a private account's for itself and its followers.
    var canSeeFollowLists: Bool {
        user.viewerCanSeeFollowLists ?? (user.isPrivate != true || isSelf || isFollowing)
    }

    /// A count's tap opens the locked sheet instead of the list. Only when
    /// the server sends the new fields: before that the tap pushed the list,
    /// whose own card answered, and it still does.
    var opensLockedListSheet: Bool { usesOpenPrivacy && !canSeeFollowLists }

    /// The "This account is private" card in place of the posts. Old server:
    /// the rule it always was. New server: the tabs always load.
    var hidesTabs: Bool {
        guard !usesOpenPrivacy else { return false }
        return (user.isLocked || user.isPrivate == true) && !isSelf && !isFollowing
    }

    var messageBlockReason: MessageBlockReason { MessageBlockReason(wire: user.messageBlockReason) }
}

/// Why the viewer can't message someone (A4, C2, C4).
enum MessageBlockReason: String, Sendable {
    /// A private account, and the viewer isn't an approved follower.
    case privateAccount = "private"
    /// Their "Who can message you" doesn't include the viewer.
    case settings
    /// A message request they haven't accepted yet. Only a refusal says so.
    case requestPending = "request_pending"

    /// A person's `messageBlockReason`. Anything the app doesn't know reads
    /// as `settings` (B1).
    init(wire: String?) {
        self = wire == Self.privateAccount.rawValue ? .privateAccount : .settings
    }

    /// The line in place of the @handle on a dimmed row (A4).
    var rowLine: String {
        self == .privateAccount ? "Private account" : "Not accepting messages"
    }
}

/// A row in New message or Send to. Dimmed only when the server said no:
/// nil is "unknown", so the row stays as it is and the server still refuses
/// the send if it must (B5).
protocol MessageablePerson {
    var viewerCanMessage: Bool? { get }
    var messageBlockReason: String? { get }
}

extension MessageablePerson {
    var isMessageBlocked: Bool { viewerCanMessage == false }
    var blockReason: MessageBlockReason { MessageBlockReason(wire: messageBlockReason) }
}

extension User: MessageablePerson {}
extension ShareRecipient: MessageablePerson {}
