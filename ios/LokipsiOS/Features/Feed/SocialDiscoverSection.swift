import SwiftUI

/// Compact "Who to follow" card — a few suggested users with a Follow action
/// (the web Social right-sidebar card). In the Social feed this is interleaved
/// after every 10th post (see `FeedTabView`), not shown once at the top.
/// Trending is intentionally NOT part of the feed — it lives only in Search.
/// Mirrors Android `WhoToFollowCard`.
struct WhoToFollowCard: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    @State private var suggested: [User] = []
    @State private var followed: Set<String> = []

    private let userService = UserService()
    private let followService = FollowService()

    var body: some View {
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
                    suggestionRow(user)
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

    private func suggestionRow(_ user: User) -> some View {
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
        let selfId = authStore.user?.id ?? ""
        let followingList = Set(authStore.user?.followingList ?? [])
        followed = followingList
        // One fetch per feed session, shared by every interleaved card.
        if let cached = WhoToFollowSuggestionsCache.suggested {
            suggested = cached.filter { $0.id != selfId }
            return
        }
        // Real recommendations with a popular/random fallback, so the card is
        // never empty. This used to be `search("a")` — whoever happened to
        // have an "a" in their name (client 2026-08-10).
        let results = (try? await userService.suggested(limit: 10)) ?? []
        let picks = Array(results.filter { $0.id != selfId && !followingList.contains($0.id) }.prefix(3))
        WhoToFollowSuggestionsCache.suggested = picks
        suggested = picks
    }

    private func toggleFollow(_ user: User) async {
        let wasFollowing = followed.contains(user.id)
        if wasFollowing { followed.remove(user.id) } else { followed.insert(user.id) }
        do {
            if wasFollowing { _ = try await followService.unfollow(user.id) }
            else { _ = try await followService.follow(user.id) }
        } catch {
            if wasFollowing { followed.insert(user.id) } else { followed.remove(user.id) }
        }
    }
}

/// Session-scoped suggestion cache so interleaved cards don't each refetch
/// (Android shares one DiscoverViewModel per destination for the same reason).
@MainActor
enum WhoToFollowSuggestionsCache {
    static var suggested: [User]?
}
