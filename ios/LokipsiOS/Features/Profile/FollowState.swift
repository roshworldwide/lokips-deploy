import Foundation

/// The follow button on a profile, and the rules that decide it — kept out of
/// `ProfileView` so they can be tested without a screen (Blank 67 B7: A
/// followed B, refreshed B's profile, and got "Follow" back with the follower
/// count bumped again).
enum FollowState: Equatable, Sendable {
    case notFollowing
    /// A private account: the request waits for its owner, and counts no follower.
    case requested
    case following

    /// What the profile should say about `user`.
    ///
    /// The server's viewer-relative fields win when it sent them (a signed-in
    /// fetch from a Blank 67 backend): they are the record. Without them — an
    /// older backend — the session's own record decides: the signed-in user's
    /// `followingList`, which `AuthStore.setFollowing` keeps current after
    /// every follow, and the requests it sent (`requested`), since such a
    /// profile says nothing about a pending one.
    static func resolve(_ user: User, followingList: [String], requested: Bool) -> FollowState {
        if user.isFollowing == true { return .following }
        if user.isFollowRequested == true { return .requested }
        if user.isFollowing == false { return .notFollowing }
        if followingList.contains(user.id) { return .following }
        return requested ? .requested : .notFollowing
    }

    /// The state a follow / unfollow call left behind.
    init(_ result: FollowResult) {
        if result.isFollowing {
            self = .following
        } else {
            self = result.pending ? .requested : .notFollowing
        }
    }

    /// The follower count to show once `result` is in, given the state and
    /// count shown before the tap: the server's count when it sent one,
    /// otherwise one more or one fewer only when the follow itself changed — a
    /// request isn't a follower, and re-following an account the server
    /// already had down as followed isn't a new one.
    static func followers(after result: FollowResult, from previous: FollowState, shown count: Int) -> Int {
        if let followers = result.followers { return max(0, followers) }
        let now = FollowState(result)
        if previous != .following && now == .following { return count + 1 }
        if previous == .following && now != .following { return max(0, count - 1) }
        return count
    }
}
