import SwiftUI

/// Compact "Who to follow" card — a few suggested users with a Follow action
/// (the web Social right-sidebar card). In the Social feed this is interleaved
/// after every 10th post (see `FeedTabView`), not shown once at the top.
/// Trending is intentionally NOT part of the feed — it lives only in Search.
/// Mirrors Android `WhoToFollowCard`.
struct WhoToFollowCard: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    private let userService = UserService()
    private let followService = FollowService()

    var body: some View {
        // Reading the shared store inside `body` is what registers this card
        // for Observation updates, so a Follow tapped on ANY interleaved card
        // repaints all of them.
        let store = WhoToFollowStore.shared
        let suggested = store.suggested
        let followed = store.followed
        VStack(alignment: .leading, spacing: 10) {
            Text("Who to follow")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            if suggested.isEmpty {
                Text("No suggestions right now")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                ForEach(suggested) { user in
                    suggestionRow(user, followed: followed)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 4)
        .task { await loadSuggested() }
    }

    private func suggestionRow(_ user: User, followed: Set<String>) -> some View {
        HStack(spacing: 10) {
            Button { path.append(FeedTabView.Route.profile(user.username)) } label: {
                HStack(spacing: 10) {
                    UserAvatar(name: user.name, imageURL: user.avatar, size: 40)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(user.name).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk).lineLimit(1)
                        Text("@\(user.username)").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted).lineLimit(1)
                    }
                }
            }.buttonStyle(.plain)
            Spacer()
            Button { Task { await toggleFollow(user) } } label: {
                Text(followed.contains(user.id) ? "Following" : "Follow")
                    .font(LokipsFont.sans(13, .bold))
                    .foregroundStyle(followed.contains(user.id) ? Color.lokipsInk : .white)
                    .padding(.horizontal, 14).padding(.vertical, 6)
                    .background(followed.contains(user.id) ? Color.clear : Color.lokipsBlue)
                    .overlay(Capsule().stroke(followed.contains(user.id) ? Color.lokipsBorder : .clear, lineWidth: 1))
                    .clipShape(Capsule())
            }.buttonStyle(.plain)
        }
    }

    private func loadSuggested() async {
        let store = WhoToFollowStore.shared
        let selfId = authStore.user?.id ?? ""
        // Seed the follow set from the session exactly ONCE. Every card's
        // `.task` runs this, and a LazyVStack row re-fires it when it scrolls
        // back in — re-seeding would revert an optimistic Follow.
        store.seedFollowed(authStore.user?.followingList ?? [])
        // One fetch per feed session, shared by every interleaved card.
        guard !store.hasLoaded else { return }
        // Real recommendations with a popular/random fallback, so the card is
        // never empty. This used to be `search("a")` — whoever happened to
        // have an "a" in their name (client 2026-08-10).
        let results = (try? await userService.suggested(limit: 10)) ?? []
        let picks = Array(results.filter { $0.id != selfId && !store.followed.contains($0.id) }.prefix(3))
        store.setSuggested(picks)
    }

    private func toggleFollow(_ user: User) async {
        let store = WhoToFollowStore.shared
        let wasFollowing = store.followed.contains(user.id)
        store.setFollowing(user.id, !wasFollowing)
        do {
            if wasFollowing { _ = try await followService.unfollow(user.id) }
            else { _ = try await followService.follow(user.id) }
        } catch {
            store.setFollowing(user.id, wasFollowing)
        }
        // PARITY-NOTE: the follow should also land in
        // `authStore.user.followingList` so ProfileView / FollowersFollowingView
        // / PostCardView agree without a refetch, but `AuthStore.user` is a
        // read-only computed projection of `phase` and AuthStore.swift is owned
        // by another batch. Needs a small `AuthStore.setFollowing(_:_:)` there.
    }
}

/// Feed-session-scoped state shared by every interleaved "Who to follow" card.
/// Android resolves ONE `DiscoverViewModel` per nav destination via
/// `hiltViewModel()` (SocialDiscoverSection.kt:40-42), so the card after post
/// 10 and the card after post 20 read the same `suggested`/`followed` state.
/// Holding either per-card meant the cards disagreed after a Follow, and a
/// recycled LazyVStack row reverted its own button.
@Observable
@MainActor
final class WhoToFollowStore {
    static let shared = WhoToFollowStore()

    /// The picks, fetched once and shared by every card.
    private(set) var suggested: [User] = []
    /// Ids the user follows — seeded from the session, then flipped
    /// optimistically.
    private(set) var followed: Set<String> = []

    /// True once the single shared fetch has happened. An empty result still
    /// counts, so cards don't re-hit the network for a known-empty list.
    private(set) var hasLoaded = false

    private var didSeedFollowed = false

    private init() {}

    func seedFollowed(_ ids: [String]) {
        guard !didSeedFollowed else { return }
        didSeedFollowed = true
        followed = Set(ids)
    }

    func setSuggested(_ users: [User]) {
        suggested = users
        hasLoaded = true
    }

    func setFollowing(_ id: String, _ isFollowing: Bool) {
        if isFollowing { followed.insert(id) } else { followed.remove(id) }
    }
}
