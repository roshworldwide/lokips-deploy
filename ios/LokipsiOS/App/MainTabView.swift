import SwiftUI

/// Five-tab root for signed-in users.
/// P2: Social and Profile tabs are real; Search/Notifications stay on
/// `ComingSoonView` until P3. Compose is a sheet, not a tab destination.
struct MainTabView: View {
    @Environment(\.authStore) private var authStore

    @State private var feedStore = FeedStore()
    @State private var selection: Tab = .social
    @State private var showCompose = false
    @State private var profilePath = NavigationPath()

    enum Tab: Hashable { case social, search, compose, notifications, profile }

    var body: some View {
        TabView(selection: $selection) {
            FeedTabView()
                .tabItem { Label("Social", systemImage: "house.fill") }
                .tag(Tab.social)

            NavigationStack {
                ComingSoonView(title: "Search", phase: "P3")
            }
            .tabItem { Label("Search", systemImage: "magnifyingglass") }
            .tag(Tab.search)

            // Compose tab is intercepted to present a sheet.
            Color.clear
                .tabItem { Label("Post", systemImage: "plus.app.fill") }
                .tag(Tab.compose)

            NavigationStack {
                ComingSoonView(title: "Notifications", phase: "P3")
            }
            .tabItem { Label("Activity", systemImage: "bell.fill") }
            .tag(Tab.notifications)

            NavigationStack(path: $profilePath) {
                Group {
                    if let user = authStore.user {
                        ProfileView(username: user.username, path: $profilePath)
                    } else {
                        ProgressView()
                    }
                }
                .navigationDestination(for: FeedTabView.Route.self) { route in
                    switch route {
                    case .post(let id): PostDetailView(postId: id, path: $profilePath)
                    case .profile(let handle):
                        // Special-case suffixes used by ProfileView for follower list:
                        if handle.hasSuffix("__followers") {
                            FollowersFollowingView(
                                userId: authStore.user?.id ?? "",
                                initialTab: .followers,
                                path: $profilePath
                            )
                        } else if handle.hasSuffix("__following") {
                            FollowersFollowingView(
                                userId: authStore.user?.id ?? "",
                                initialTab: .following,
                                path: $profilePath
                            )
                        } else {
                            ProfileView(username: handle, path: $profilePath)
                        }
                    case .hashtag(let tag): HashtagFeedView(tag: tag, path: $profilePath)
                    }
                }
                .toolbar { signOutButton }
            }
            .tabItem { Label("Profile", systemImage: "person.fill") }
            .tag(Tab.profile)
        }
        .environment(\.feedStore, feedStore)
        .onChange(of: selection) { _, newValue in
            if newValue == .compose {
                showCompose = true
                // Restore previous tab.
                selection = .social
            }
        }
        .sheet(isPresented: $showCompose) {
            NavigationStack { ComposePostView() }
                .environment(\.feedStore, feedStore)
                .environment(\.authStore, authStore)
        }
        .overlay(alignment: .top) {
            ToastHost()
        }
    }

    @ToolbarContentBuilder
    private var signOutButton: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Button("Sign out", role: .destructive) {
                    Task { await authStore.signOut() }
                }
            } label: {
                Image(systemName: "ellipsis.circle")
            }
        }
    }
}

/// Placeholder used by tabs that don't have a real screen yet.
/// Removed once every tab has its own implementation.
struct ComingSoonView: View {
    let title: String
    let phase: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "hammer.fill")
                .font(.system(size: 48))
                .foregroundStyle(.secondary)
            Text(title)
                .font(.title2.bold())
            Text("Coming in \(phase)")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .navigationTitle(title)
    }
}

#Preview {
    MainTabView()
        .environment(\.authStore, AuthStore())
}
