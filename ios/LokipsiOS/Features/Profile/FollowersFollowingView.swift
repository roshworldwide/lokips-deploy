import SwiftUI

/// Tabbed list of followers + following for a user. Mirrors the web's
/// `/profile/:username/followers-following?tab=…` route.
struct FollowersFollowingView: View {
    enum Tab: Hashable { case followers, following }

    let userId: String
    @State var initialTab: Tab = .followers
    @Binding var path: NavigationPath

    @State private var followers: [User] = []
    @State private var following: [User] = []
    @State private var isLoading = false
    @State private var selectedTab: Tab = .followers

    private let service = FollowService()

    var body: some View {
        VStack(spacing: 0) {
            Picker("Tab", selection: $selectedTab) {
                Text("Followers").tag(Tab.followers)
                Text("Following").tag(Tab.following)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            Divider()

            list
        }
        .onAppear { selectedTab = initialTab; Task { await load() } }
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private var list: some View {
        let users = (selectedTab == .followers) ? followers : following
        if isLoading && users.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if users.isEmpty {
            EmptyStateView(
                systemImage: selectedTab == .followers ? "person.2" : "person.crop.circle.badge.plus",
                title: selectedTab == .followers ? "No followers yet" : "Not following anyone",
                message: nil
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(users) { user in
                        Button { path.append(FeedTabView.Route.profile(user.username)) } label: {
                            HStack(spacing: 12) {
                                UserAvatar(name: user.name, imageURL: user.avatar, size: 44)
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(user.name).font(LokipsFont.sans(15, .semibold))
                                    Text("@\(user.username)").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(.horizontal, 16).padding(.vertical, 12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 72)
                    }
                }
            }
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let f = (try? service.followers(of: userId)) ?? []
        async let g = (try? service.following(of: userId)) ?? []
        followers = await f
        following = await g
    }
}
