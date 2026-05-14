import SwiftUI

/// Five-tab root for signed-in users.
/// P3: Social / Search / Notifications / Profile are real screens.
/// Compose stays as a sheet presented from the centre tab.
struct MainTabView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore
    @Environment(\.notificationStore) private var notificationStore

    @State private var selection: Tab = .social
    @State private var showCompose = false
    @State private var profilePath = NavigationPath()

    enum Tab: Hashable { case social, search, compose, notifications, profile }

    var body: some View {
        TabView(selection: $selection) {
            FeedTabView()
                .tabItem { Label("Social", systemImage: "house.fill") }
                .tag(Tab.social)

            SearchView()
                .tabItem { Label("Search", systemImage: "magnifyingglass") }
                .tag(Tab.search)

            // Compose tab is intercepted to present a sheet.
            Color.clear
                .tabItem { Label("Post", systemImage: "plus.app.fill") }
                .tag(Tab.compose)

            NotificationsView()
                .tabItem { Label("Activity", systemImage: "bell.fill") }
                .badge(notificationStore.unreadCount > 0 ? notificationStore.unreadCount : 0)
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
                    case .post(let id):
                        PostDetailView(postId: id, path: $profilePath)
                    case .profile(let handle):
                        // Suffix hack from ProfileView's stats buttons. P4+
                        // will switch to a dedicated route case.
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
                    case .hashtag(let tag):
                        HashtagFeedView(tag: tag, path: $profilePath)
                    }
                }
                .toolbar { signOutButton }
            }
            .tabItem { Label("Profile", systemImage: "person.fill") }
            .tag(Tab.profile)
        }
        .onChange(of: selection) { _, newValue in
            if newValue == .compose {
                showCompose = true
                selection = .social
            }
        }
        // Push-tap routing: switch tab + push the right destination.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsPushTapped)) { note in
            guard let payload = note.userInfo?["payload"] as? LokipsPushPayload else { return }
            routeFromPush(payload)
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

    // MARK: - Push routing

    private func routeFromPush(_ payload: LokipsPushPayload) {
        switch payload.type {
        case .like, .repost, .reply, .toolLike:
            if payload.postId != nil {
                // Send the user to the Notifications tab where they can tap
                // the matching entry — also a simple route for an MVP push.
                // Direct deep-link to the post is a P4 improvement.
                selection = .notifications
            }
        case .message:
            selection = .notifications  // P4 will route to inbox
        case .follow, .followRequest, .followAccepted:
            selection = .notifications
        case .collaborationRequest:
            selection = .notifications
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

#Preview {
    MainTabView()
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
        .environment(\.notificationStore, NotificationStore())
}
