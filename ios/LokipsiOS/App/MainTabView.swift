import SwiftUI

/// Five-tab root for signed-in users.
/// P4: replaced the awkward centered Compose-tab with a Messages tab.
/// Compose now lives in FeedTabView's toolbar (where it always was) and is
/// also reachable from the iPad sidebar in future iPadOS layouts.
struct MainTabView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore
    @Environment(\.notificationStore) private var notificationStore
    @Environment(\.inboxStore) private var inboxStore

    @State private var selection: Tab = .social
    @State private var profilePath = NavigationPath()

    enum Tab: Hashable { case social, search, messages, activity, profile }

    var body: some View {
        TabView(selection: $selection) {
            FeedTabView()
                .tabItem { Label("Social", systemImage: "house.fill") }
                .tag(Tab.social)

            SearchView()
                .tabItem { Label("Search", systemImage: "magnifyingglass") }
                .tag(Tab.search)

            InboxView()
                .tabItem { Label("Messages", systemImage: "envelope.fill") }
                .badge(inboxStore.totalUnread > 0 ? inboxStore.totalUnread : 0)
                .tag(Tab.messages)

            NotificationsView()
                .tabItem { Label("Activity", systemImage: "bell.fill") }
                .badge(notificationStore.unreadCount > 0 ? notificationStore.unreadCount : 0)
                .tag(Tab.activity)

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
        // Push-tap routing: switch tab + push the right destination.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsPushTapped)) { note in
            guard let payload = note.userInfo?["payload"] as? LokipsPushPayload else { return }
            routeFromPush(payload)
        }
        // Profile-screen "Message" button posts this; we hop to Messages tab
        // and let InboxView push the conversation.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenConversation)) { _ in
            selection = .messages
        }
        .overlay(alignment: .top) {
            ToastHost()
        }
    }

    // MARK: - Push routing

    private func routeFromPush(_ payload: LokipsPushPayload) {
        switch payload.type {
        case .message:
            selection = .messages
            if let convoId = payload.conversationId {
                // InboxView listens for this and pushes its NavigationStack.
                NotificationCenter.default.post(
                    name: .lokipsOpenConversation,
                    object: nil,
                    userInfo: ["conversationId": convoId]
                )
            }
        case .like, .repost, .reply, .toolLike:
            selection = .activity  // Activity → the user can tap the matching row
        case .follow, .followRequest, .followAccepted, .collaborationRequest:
            selection = .activity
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
        .environment(\.inboxStore, InboxStore())
}
