import SwiftUI

struct MainTabView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore
    @Environment(\.notificationStore) private var notificationStore
    @Environment(\.inboxStore) private var inboxStore

    @State private var selection: Tab = .social
    @State private var homePath = NavigationPath()
    @State private var profilePath = NavigationPath()
    @State private var drawerOpen = false

    // The Opinions screens (Features/Opinions, the LokipsOpinions package),
    // opened from the Social page's lower nav bar. They lie over the tabs
    // rather than being a sixth TabView tab: on iPhone a sixth tab sends the
    // fifth and sixth into UIKit's "More" controller, which put a second
    // navigation bar with a "More" back button on Activity and Profile. The
    // store (on the Opinions API since Blank 67) lives here, so leaving
    // Opinions keeps what it loaded; RootView's `.id(user.id)` makes a new one
    // per account, so one account's opinion ID, votes and saves never show
    // under another.
    @State private var opinionsShown = false
    @State private var opinionsStore = OpinionsStore()

    // The Send video / Send post screen, for every Share on a media post. Owned
    // here, at the session's root, so nothing a screen rebuilds can close it —
    // a feed card that owned it lost it to the refresh after WhatsApp and back.
    @State private var sendPresenter = SendPostPresenter.shared

    // The system tab bar stays hidden app-wide; the Social landing page draws
    // its own LowerNavBar (Home opens this drawer), and every other screen
    // navigates through the drawer.
    private let showBottomTabBar = false
    private var tabBarVisibility: Visibility { showBottomTabBar ? .visible : .hidden }

    enum Tab: Hashable { case social, search, messages, activity, profile }

    var body: some View {
        ZStack(alignment: .leading) {
            ZStack {
                tabShell
                    // Saved → Opinions lists what was saved in Opinions.
                    .environment(\.opinionsStore, opinionsStore)
                if opinionsShown {
                    // Modal for VoiceOver, like the drawer: the feed's bar and
                    // compose button are still under it.
                    OpinionsRootView(store: opinionsStore, lowerNavBar: opinionsLowerNavBar)
                        .accessibilityAddTraits(.isModal)
                }
            }
            .simultaneousGesture(
                DragGesture(minimumDistance: 25)
                    .onEnded { v in
                        if !drawerOpen, !VideoScrub.isActive, v.startLocation.x < 60,
                           v.translation.width > 70, abs(v.translation.height) < 60 {
                            NotificationCenter.default.post(name: .lokipsOpenDrawer, object: nil)
                            withAnimation(.snappy(duration: 0.25)) { drawerOpen = true }
                        }
                    }
            )

            if drawerOpen {
                Color.black.opacity(0.4).ignoresSafeArea()
                    .transition(.opacity)
                    .onTapGesture { closeDrawer() }
                NavDrawer(onNavigate: handleDrawer, onClose: closeDrawer)
                    .accessibilityAddTraits(.isModal)
                    .accessibilityAction(.escape) { closeDrawer() }
                    .containerRelativeFrame(.horizontal) { width, _ in min(width * 0.85, 320) }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .ignoresSafeArea(edges: .bottom)
                    .simultaneousGesture(
                        DragGesture(minimumDistance: 25)
                            .onEnded { v in
                                if v.translation.width < -70, abs(v.translation.height) < 60 {
                                    closeDrawer()
                                }
                            }
                    )
                    .transition(.move(edge: .leading))
                    .zIndex(1)
            }
        }
        .onOpenURL { url in open(url) }
        .preference(key: LightOnlyScreenKey.self, value: opinionsShown)
        .sheet(item: $sendPresenter.request, onDismiss: { sendPresenter.didDismiss() }) { request in
            SendPostView(request: request)
                .onAppear { sendPresenter.didShow(request) }
        }
    }

    private func open(_ url: URL) {
        guard let link = DeepLink.parse(url) else { return }
        Task {
            await Analytics.shared.track(.appOpenedFromDeepLink, ["path": .string(url.path)])
        }
        AnalyticsLaunch.note(.deep_link)
        closeDrawer()
        opinionsShown = false
        selection = .profile
        profilePath = NavigationPath()
        switch link {
        case .post(let id):        profilePath.append(FeedTabView.Route.post(id))
        case .profile(let handle): profilePath.append(FeedTabView.Route.profile(handle))
        case .tool(let id):        profilePath.append(MoreRoute.tool(id))
        }
    }

    private var tabShell: some View {
        TabView(selection: $selection) {
            FeedTabView(
                openDrawer: { withAnimation(.snappy(duration: 0.25)) { drawerOpen = true } },
                unreadNotifications: notificationStore.unreadCount,
                openNotifications: { selection = .activity },
                unreadMessages: inboxStore.totalUnread,
                // The bar's Opinions item opens the Opinions home.
                openOpinions: showOpinionsHome,
                openMessages: { selection = .messages },
                behindDrawer: drawerOpen,
                covered: opinionsShown,
                path: $homePath
            )
            .toolbar(tabBarVisibility, for: .tabBar)
            .tabItem { Label("Social", systemImage: "house.fill") }
            .tag(Tab.social)

            SearchView(openHome: goHome, openOpinions: showOpinionsHome, openMessages: { selection = .messages },
                       openNotifications: { selection = .activity })
                .toolbar(tabBarVisibility, for: .tabBar)
                .tabItem { Label("Search", systemImage: "magnifyingglass") }
                .tag(Tab.search)

            InboxView(openHome: goHome, openOpinions: showOpinionsHome)
                .toolbar(tabBarVisibility, for: .tabBar)
                .tabItem { Label("Messages", systemImage: "envelope.fill") }
                .badge(inboxStore.totalUnread > 0 ? inboxStore.totalUnread : 0)
                .tag(Tab.messages)

            NotificationsView()
                .toolbar(tabBarVisibility, for: .tabBar)
                .tabItem { Label("Activity", systemImage: "bell.fill") }
                .badge(notificationStore.unreadCount > 0 ? notificationStore.unreadCount : 0)
                .tag(Tab.activity)

            profileTab
                .toolbar(tabBarVisibility, for: .tabBar)
                .tabItem { Label("Profile", systemImage: "person.fill") }
                .tag(Tab.profile)
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsPushTapped)) { note in
            guard let payload = note.userInfo?["payload"] as? LokipsPushPayload else { return }
            routeFromPush(payload)
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenConversation)) { _ in
            opinionsShown = false
            selection = .messages
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenSearch)) { _ in
            opinionsShown = false
            selection = .search
        }
        // Saved → Opinions: open Opinions at that topic's thread.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenOpinion)) { note in
            guard let topicId = note.userInfo?["topicId"] as? String else { return }
            opinionsStore.openRequest = .init(topicId: topicId, opinionId: note.userInfo?["opinionId"] as? String)
            closeDrawer()
            opinionsShown = true
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
            withAnimation(.snappy(duration: 0.25)) { drawerOpen = true }
        }
    }

    private func closeDrawer() {
        withAnimation(.snappy(duration: 0.2)) { drawerOpen = false }
    }

    // MARK: Lower nav bar (Blank 70: on Social, the inbox and the Opinions home; Search since 1.0.19)

    /// Home from the inbox or Opinions: the Social landing page itself, where
    /// the bar's Home opens the drawer.
    private func goHome() {
        opinionsShown = false
        homePath = NavigationPath()
        selection = .social
    }

    private func showOpinionsHome() {
        opinionsStore.path = []
        opinionsShown = true
    }

    /// The bar under the Opinions home. Clips opens on Social's stack, as from
    /// the Social page (Opinions has no Clips route), so Back leads home.
    private var opinionsLowerNavBar: LowerNavBar {
        LowerNavBar(
            page: .opinions,
            unreadMessages: inboxStore.totalUnread,
            openHome: goHome,
            openVideos: {
                goHome()
                homePath.append(MoreRoute.videos)
            },
            // The page you're on: fetch the latest topics.
            openOpinions: { Task { await opinionsStore.loadHome() } },
            openMessages: {
                opinionsShown = false
                selection = .messages
            }
        )
    }

    private func handleDrawer(_ action: DrawerAction) {
        closeDrawer()
        switch action {
        case .section(let tab):
            // Drawer rows are top-level: "Social" always lands on the feed
            // itself (and so its lower nav bar), "Profile" on your own profile,
            // not on whatever was pushed there.
            if tab == .social { homePath = NavigationPath() }
            if tab == .profile { profilePath = NavigationPath() }
            opinionsShown = false
            selection = tab
        case .more(let route):
            opinionsShown = false
            selection = .social
            homePath = NavigationPath()
            homePath.append(route)
        case .comingSoon(let name):
            ToastCenter.shared.show("\(name) is coming soon", systemImage: "clock")
        }
    }

    @ViewBuilder
    private var profileTab: some View {
        NavigationStack(path: $profilePath) {
            Group {
                if let user = authStore.user {
                    ProfileView(username: user.username, path: $profilePath)
                } else {
                    ProgressView()
                }
            }
            .navigationDestination(for: FeedTabView.Route.self) { route in
                feedRoute(route)
            }
            .navigationDestination(for: MoreRoute.self) { route in
                MoreRouteView(route: route, path: $profilePath)
            }
            .toolbar { profileToolbar }
        }
    }

    @ViewBuilder
    private func feedRoute(_ route: FeedTabView.Route) -> some View {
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
            SearchResultsScreen(query: "#\(tag)", path: $profilePath)
        }
    }


    @ToolbarContentBuilder
    private var profileToolbar: some ToolbarContent {
        // Leading avatar only. The trailing "ellipsis" menu used to repeat the
        // entire drawer here (Explore / You / Library / App / Log out), so the
        // same options existed twice on one screen — removed 23 Sep 2026. The
        // drawer this avatar opens is the single home for all of them.
        ToolbarItem(placement: .topBarLeading) {
            DrawerAvatar { withAnimation(.snappy(duration: 0.25)) { drawerOpen = true } }
        }
    }

    private func routeFromPush(_ payload: LokipsPushPayload) {
        opinionsShown = false
        switch payload.type {
        case .message:
            selection = .messages
            if let convoId = payload.conversationId {
                NotificationCenter.default.post(
                    name: .lokipsOpenConversation,
                    object: nil,
                    userInfo: ["conversationId": convoId]
                )
            }
        case .like, .repost, .reply, .toolLike,
             .follow, .followRequest, .followAccepted, .collaborationRequest,
             .collaborationAccepted, .collaborationInvite,
             .toolVersion, .toolVersionApproved, .toolVersionRejected,
             .resumeParseFailed, .subscriptionCancelled, .unknown:
            selection = .activity
        // Engagement pushes have no row waiting in the list, so sending the
        // user to an Activity tab that won't show them would be a dead end.
        // Opening the app on the feed is the honest landing.
        case .campaign, .postLowReach, .collabPending, .videoFollowDispatched:
            selection = .social
        }
    }
}

extension Notification.Name {
    static let lokipsOpenSearch = Notification.Name("LokipsOpenSearch")
    static let lokipsOpenDrawer = Notification.Name("LokipsOpenDrawer")
}

/// True while a light-only screen is showing — the Opinions screens, which
/// paint white pages but leave some text, their sheet and the status bar to
/// the system, so the dark theme turned them white-on-white. LokipsApp renders
/// the window light meanwhile: only the app's root can override the theme.
struct LightOnlyScreenKey: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

#Preview {
    MainTabView()
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
        .environment(\.notificationStore, NotificationStore())
        .environment(\.inboxStore, InboxStore())
}
