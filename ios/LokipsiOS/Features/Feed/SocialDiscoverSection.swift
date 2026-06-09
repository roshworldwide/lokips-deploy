import SwiftUI

/// Trending topics + Who-to-follow — the web's Social right-sidebar cards
/// (`XLayout.tsx`), surfaced at the top of the iOS Social feed. Trending is
/// derived from the feed's hashtags; Who-to-follow uses suggested users.
struct SocialDiscoverSection: View {
    let posts: [Post]
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    @State private var suggested: [User] = []
    @State private var followed: Set<String> = []
    @State private var loaded = false

    private let userService = UserService()
    private let followService = FollowService()

    private var trending: [(tag: String, count: Int)] {
        var counts: [String: Int] = [:]
        for p in posts {
            for raw in p.hashtags {
                let tag = raw.hasPrefix("#") ? String(raw.dropFirst()) : raw
                if !tag.isEmpty { counts[tag, default: 0] += 1 }
            }
        }
        return counts.sorted { $0.value > $1.value }.prefix(5).map { ($0.key, $0.value) }
    }

    var body: some View {
        VStack(spacing: 12) {
            card(title: "Trending") {
                if trending.isEmpty {
                    Text("No trending topics currently")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    ForEach(trending, id: \.tag) { item in
                        Button { path.append(FeedTabView.Route.hashtag(item.tag)) } label: {
                            VStack(alignment: .leading, spacing: 1) {
                                Text("#\(item.tag)").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                                Text("\(item.count) \(item.count == 1 ? "post" : "posts")")
                                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }.buttonStyle(.plain)
                    }
                }
            }

            card(title: "Who to follow") {
                if suggested.isEmpty {
                    Text("No suggestions right now")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    ForEach(suggested) { user in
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
                }
            }
        }
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 4)
        .task { await loadSuggested() }
    }

    private func card<C: View>(title: String, @ViewBuilder content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
            content()
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private func loadSuggested() async {
        guard !loaded else { return }
        loaded = true
        let selfId = authStore.user?.id ?? ""
        let followingList = Set(authStore.user?.followingList ?? [])
        followed = followingList
        let results = (try? await userService.search("a", limit: 10)) ?? []
        suggested = Array(results.filter { $0.id != selfId && !followingList.contains($0.id) }.prefix(3))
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
