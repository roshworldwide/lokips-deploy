import SwiftUI

struct WhoToFollowCard: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    private let userService = UserService()
    private let followService = FollowService()

    var body: some View {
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
        store.seedFollowed(authStore.user?.followingList ?? [])
        guard !store.hasLoaded else { return }
        let results = (try? await userService.suggested(limit: 10)) ?? []
        let picks = Array(results.filter { $0.id != selfId && !store.followed.contains($0.id) }.prefix(3))
        store.setSuggested(picks)
    }

    private func toggleFollow(_ user: User) async {
        let store = WhoToFollowStore.shared
        let wasFollowing = store.followed.contains(user.id)
        store.setFollowing(user.id, !wasFollowing)
        do {
            let result = wasFollowing
                ? try await followService.unfollow(user.id)
                : try await followService.follow(user.id)
            store.setFollowing(user.id, result.isFollowing)
            authStore.setFollowing(userId: user.id, following: result.isFollowing,
                                   requested: result.pending, followers: result.followers)
            if result.pending {
                ToastCenter.shared.show("Requested to follow @\(user.username)", systemImage: "person.badge.clock")
            }
        } catch {
            store.setFollowing(user.id, wasFollowing)
        }
    }
}

@Observable
@MainActor
final class WhoToFollowStore {
    static let shared = WhoToFollowStore()

    private(set) var suggested: [User] = []
    private(set) var followed: Set<String> = []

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
