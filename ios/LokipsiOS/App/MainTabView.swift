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

    // The Send video / Send post screen, for every Share on a media post. Owned
    // here, at the session's root, so nothing a screen rebuilds can close it —
    // a feed card that owned it lost it to the refresh after WhatsApp and back.
    @State private var sendPresenter = SendPostPresenter.shared

    // The reply composer, for every Reply in the app, owned here for the same
    // reason: a card or reply row that owned it took it along when rebuilt.
    @State private var replyPresenter = ReplyComposerPresenter.shared

    // Drops (handed off in Drops/Lokips_Drops_iOS), the lower nav bar's middle
    // item. It lies over the tabs rather than being a sixth TabView tab: on
    // iPhone a sixth tab sends the fifth and sixth into UIKit's "More"
    // controller, which put a second navigation bar on Activity and Profile.
    // One store per account: RootView's `.id(user.id)` makes a new MainTabView,
    // so one account's drops, rings and uploads never show under another.
    @State private var dropsShown = false
    @State private var dropsStore: DropsStore?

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
                if dropsShown, let store = dropsStore {
                    // Modal for VoiceOver, like the drawer: the feed's bar and
                    // compose button are still under it.
                    DropsFeatureView(store: store, bottomBar: AnyView(dropsLowerNavBar), onOpenProfile: openProfileFromDrops)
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
        // A drop keeps uploading after its composer closes: the banner shows
        // on any screen until it's up.
        .overlay(alignment: .top) {
            if let label = dropsStore?.uploadingLabel {
                HStack(spacing: 10) {
                    ProgressView().tint(.white)
                    Text(label).font(LokipsFont.sans(13, .semibold))
                }
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(Color(dropsHex: DropsPalette.ink), in: Capsule())
                .foregroundStyle(.white)
                .padding(.top, 8)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("drops-upload-banner")
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.2), value: dropsStore?.uploadingLabel)
        .sheet(item: $sendPresenter.request, onDismiss: { sendPresenter.didDismiss() }) { request in
            SendPostView(request: request)
                .onAppear { sendPresenter.didShow(request) }
        }
        .sheet(item: $replyPresenter.request) { request in
            PostReplyComposerSheet(target: request.target, onSubmit: request.onSubmit)
        }
    }

    private func open(_ url: URL) {
        guard let link = DeepLink.parse(url) else { return }
        Task {
            await Analytics.shared.track(.appOpenedFromDeepLink, ["path": .string(url.path)])
        }
        AnalyticsLaunch.note(.deep_link)
        closeDrawer()
        dropsShown = false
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
                openDrops: showDrops,
                openMessages: { selection = .messages },
                openProfile: openOwnProfile,
                behindDrawer: drawerOpen,
                covered: dropsShown,
                path: $homePath
            )
            .toolbar(tabBarVisibility, for: .tabBar)
            .tabItem { Label("Social", systemImage: "house.fill") }
            .tag(Tab.social)

            SearchView()
                .toolbar(tabBarVisibility, for: .tabBar)
                .tabItem { Label("Search", systemImage: "magnifyingglass") }
                .tag(Tab.search)

            InboxView(openHome: goHome, openDrops: showDrops, openProfile: openOwnProfile)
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
            dropsShown = false
            selection = .messages
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenSearch)) { _ in
            dropsShown = false
            selection = .search
        }
        // A drop mention, from the Notifications list.
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrops)) { _ in
            showDrops()
        }
        .onReceive(NotificationCenter.default.publisher(for: .lokipsOpenDrawer)) { _ in
            withAnimation(.snappy(duration: 0.25)) { drawerOpen = true }
        }
    }

    private func closeDrawer() {
        withAnimation(.snappy(duration: 0.2)) { drawerOpen = false }
    }

    // MARK: Lower nav bar (on Social, the inbox and Drops)

    /// Home from the inbox or Drops: the Social landing page itself, where the
    /// bar's Home opens the drawer.
    private func goHome() {
        dropsShown = false
        homePath = NavigationPath()
        selection = .social
    }

    /// The bar's Profile: your own profile, from its top.
    private func openOwnProfile() {
        dropsShown = false
        profilePath = NavigationPath()
        selection = .profile
    }

    /// The bar's middle item. The store is made on first use, for the account
    /// signed in now; the screen refreshes itself each time it shows.
    private func showDrops() {
        if dropsStore == nil, let me = authStore.user?.id {
            dropsStore = DropsStore(meId: me, repository: LokipsDropsRepository())
        }
        guard dropsStore != nil else { return }
        closeDrawer()
        dropsShown = true
    }

    /// The bar under Drops, Drops current. Videos opens on Social's stack, as
    /// from the Social page, so Back leads home.
    private var dropsLowerNavBar: LowerNavBar {
        LowerNavBar(
            page: .drops,
            unreadMessages: inboxStore.totalUnread,
            openHome: goHome,
            openVideos: {
                goHome()
                homePath.append(MoreRoute.videos)
            },
            // The page you're on: fetch the latest.
            openDrops: { Task { await dropsStore?.refresh() } },
            openMessages: {
                dropsShown = false
                selection = .messages
            },
            openProfile: openOwnProfile
        )
    }

    /// "by @handle" in the drop viewer: that person's Lokips profile, on
    /// Social's stack, once the viewer has slid away.
    private func openProfileFromDrops(_ userId: String) {
        guard let handle = dropsStore?.handle(forUserId: userId) else { return }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(350))
            dropsShown = false
            selection = .social
            homePath = NavigationPath()
            homePath.append(FeedTabView.Route.profile(handle))
        }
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
            dropsShown = false
            selection = tab
        case .more(let route):
            dropsShown = false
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
        dropsShown = false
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
        // Someone mentioned you in their drop: Drops, where their ring is.
        case .dropMention:
            showDrops()
        }
    }
}

extension Notification.Name {
    static let lokipsOpenSearch = Notification.Name("LokipsOpenSearch")
    static let lokipsOpenDrawer = Notification.Name("LokipsOpenDrawer")
    static let lokipsOpenDrops = Notification.Name("LokipsOpenDrops")
}

#Preview {
    MainTabView()
        .environment(\.authStore, AuthStore())
        .environment(\.feedStore, FeedStore())
        .environment(\.notificationStore, NotificationStore())
        .environment(\.inboxStore, InboxStore())
}
