import SwiftUI

/// Five-tab root for signed-in users.
/// P5: Profile tab's overflow menu is now a real "More" sheet with entries
/// for Clubs, Work (jobs), Tools (P6), Premium (P7), etc. Each entry pushes
/// a `MoreRoute` value onto the Profile NavigationStack.
struct MainTabView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.feedStore) private var feedStore
    @Environment(\.notificationStore) private var notificationStore
    @Environment(\.inboxStore) private var inboxStore

    @State private var selection: Tab = .social
    @State private var homePath = NavigationPath()
    @State private var profilePath = NavigationPath()
    @State private var drawerOpen = false

    /// Web mobile has NO bottom tab bar — navigation is the drawer + in-page.
    /// Flip to `true` to restore the native bottom tab bar (one-line revert).
    private let showBottomTabBar = false
    private var tabBarVisibility: Visibility { showBottomTabBar ? .visible : .hidden }

    enum Tab: Hashable { case social, search, messages, activity, profile }

    var body: some View {
        ZStack(alignment: .leading) {
            tabShell
                // Edge swipe-right opens the drawer (web behavior). Restricted to
                // the left edge so it doesn't fight content scroll/taps.
                .simultaneousGesture(
                    DragGesture(minimumDistance: 25)
                        .onEnded { v in
                            if !drawerOpen, v.startLocation.x < 60,
                               v.translation.width > 70, abs(v.translation.height) < 60 {
                                // Announce like every other drawer entry point so
                                // listeners (e.g. Search's keyboard dismissal)
                                // fire on the swipe path too.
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
                    // Capped at 320 like both references (Android's fixed
                    // 320.dp Surface, web's `w-[80%] max-w-xs`) — 85% alone
                    // ran ~364pt on a Pro Max and far wider on iPad.
                    .frame(width: min(UIScreen.main.bounds.width * 0.85, 320))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .ignoresSafeArea(edges: .bottom)
                    // Swipe the open drawer left to close it — Material's
                    // ModalNavigationDrawer is drag-dismissible both ways.
                    // Simultaneous so the drawer's own list still scrolls; the
                    // horizontal/vertical thresholds keep a scroll from closing it.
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
        // A tapped https://lokips.com/... link (WhatsApp, Mail, Safari) arrives
        // here once the associated-domains entitlement + AASA are in place.
        // Unrecognised paths return nil from the parser and are handed back to
        // the system, which opens them in the browser as before.
        .onOpenURL { url in open(url) }
    }

    /// Route a Universal Link to the screen that matches it.
    ///
    /// Everything is pushed onto the PROFILE tab's stack: it already declares
    /// `navigationDestination` for both `FeedTabView.Route` and `MoreRoute`, so
    /// posts, profiles and tools all have a destination there without adding a
    /// parallel set to the home stack.
    private func open(_ url: URL) {
        guard let link = DeepLink.parse(url) else { return }
        // `path` only — never the query string, which can carry campaign or
        // personal parameters the spec does not allow us to store.
        Task {
            await Analytics.shared.track(.appOpenedFromDeepLink, ["path": .string(url.path)])
        }
        AnalyticsLaunch.note(.deep_link)
        closeDrawer()
        selection = .profile
        // Drop any half-built stack so the link lands on a predictable screen
        // rather than on top of whatever the user was browsing.
        profilePath = NavigationPath()
        switch link {
        case .post(let id):        profilePath.append(FeedTabView.Route.post(id))
        case .profile(let handle): profilePath.append(FeedTabView.Route.profile(handle))
        case .tool(let id):        profilePath.append(MoreRoute.tool(id))
        case .club(let id):        profilePath.append(MoreRoute.club(id))
        }
    }

    private var tabShell: some View {
        TabView(selection: $selection) {
            FeedTabView(
                openDrawer: { withAnimation(.snappy(duration: 0.25)) { drawerOpen = true } },
                unreadNotifications: notificationStore.unreadCount,
                openNotifications: { selection = .activity },
                path: $homePath
            )
            .toolbar(tabBarVisibility, for: .tabBar)
            .tabItem { Label("Social", systemImage: "house.fill") }
            .tag(Tab.social)

            SearchView()
                .toolbar(tabBarVisibility, for: .tabBar)
                .tabItem { Label("Search", systemImage: "magnifyingglass") }
                .tag(Tab.search)

            InboxView()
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
            selection = .messages
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenSearch)) { _ in
            selection = .search
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
            withAnimation(.snappy(duration: 0.25)) { drawerOpen = true }
        }
    }

    private func closeDrawer() {
        withAnimation(.snappy(duration: 0.2)) { drawerOpen = false }
    }

    private func handleDrawer(_ action: DrawerAction) {
        closeDrawer()
        switch action {
        case .section(let tab):
            selection = tab
        case .more(let route):
            // Open drawer destinations on the home stack → "back" returns to the
            // feed (the web's home), not Profile.
            selection = .social
            homePath.append(route)
        case .comingSoon(let name):
            ToastCenter.shared.show("\(name) is coming soon", systemImage: "clock")
        }
    }

    // MARK: - Profile tab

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
            // A hashtag opens the SAME results a typed search does
            // (client 2026-08-10).
            SearchResultsScreen(query: "#\(tag)", path: $profilePath)
        }
    }


    @ToolbarContentBuilder
    private var profileToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            DrawerAvatar { withAnimation(.snappy(duration: 0.25)) { drawerOpen = true } }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Section("Explore") {
                    Button {
                        profilePath.append(MoreRoute.clubs)
                    } label: { Label("Clubs", systemImage: "person.3.fill") }
                    Button {
                        profilePath.append(MoreRoute.jobs)
                    } label: { Label("Work", systemImage: "briefcase.fill") }
                    Button {
                        profilePath.append(MoreRoute.tools)
                    } label: { Label("Web Network", systemImage: "globe") }
                    // Innovation temporarily hidden
                    // Button {
                    //     profilePath.append(MoreRoute.innovation)
                    // } label: { Label("Innovation", systemImage: "lightbulb.fill") }
                }
                Section("You") {
                    Button {
                        profilePath.append(MoreRoute.manageProjects)
                    } label: { Label("Manage projects", systemImage: "square.grid.2x2.fill") }
                    Button {
                        profilePath.append(MoreRoute.companies)
                    } label: { Label("My companies", systemImage: "building.2.fill") }
                    Button {
                        profilePath.append(MoreRoute.ads)
                    } label: { Label("Ads Office", systemImage: "megaphone.fill") }
                    Button {
                        profilePath.append(MoreRoute.revenueAnalytics)
                    } label: { Label("Revenue", systemImage: "indianrupeesign.square.fill") }
                    Button {
                        profilePath.append(MoreRoute.payouts)
                    } label: { Label("Payouts", systemImage: "indianrupeesign.circle.fill") }
                    Button {
                        profilePath.append(MoreRoute.premium)
                    } label: {
                        // No SF Symbol is a cut gem; GemIcon draws the same
                        // silhouette the web build uses (lucide `Gem`).
                        Label { Text("Executive Room") } icon: { GemIcon(size: 18) }
                    }
                }
                Section("Library") {
                    Button {
                        profilePath.append(MoreRoute.saved)
                    } label: { Label("Saved", systemImage: "bookmark.fill") }
                }
                Section("App") {
                    Button {
                        profilePath.append(MoreRoute.settings())
                    } label: { Label("Settings & Privacy", systemImage: "gearshape.fill") }
                    Button {
                        profilePath.append(MoreRoute.support)
                    } label: { Label("Help & Support", systemImage: "questionmark.circle.fill") }
                }
                Divider()
                Button(role: .destructive) {
                    Task { await authStore.signOut() }
                } label: {
                    Label("Log out @\(authStore.user?.username ?? "")",
                          systemImage: "rectangle.portrait.and.arrow.right")
                }
            } label: {
                Image(systemName: "ellipsis").foregroundStyle(.lokipsInk)
            }
        }
    }

    // MARK: - Push routing

    private func routeFromPush(_ payload: LokipsPushPayload) {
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
             .collaborationAccepted, .unknown:
            selection = .activity
        }
    }
}

extension Notification.Name {
    /// Posted by the home "search" affordance; MainTabView switches to the Search tab.
    static let lokipsOpenSearch = Notification.Name("LokipsOpenSearch")
    /// Posted by the hamburger on any screen; MainTabView opens the nav drawer.
    static let lokipsOpenDrawer = Notification.Name("LokipsOpenDrawer")
}

#Preview {
    MainTabView()
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
        .environment(\.notificationStore, NotificationStore())
        .environment(\.inboxStore, InboxStore())
}
