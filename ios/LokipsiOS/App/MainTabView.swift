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
                                withAnimation(.snappy(duration: 0.25)) { drawerOpen = true }
                            }
                        }
                )

            if drawerOpen {
                Color.black.opacity(0.4).ignoresSafeArea()
                    .transition(.opacity)
                    .onTapGesture { closeDrawer() }
                NavDrawer(onNavigate: handleDrawer, onClose: closeDrawer)
                    .frame(width: UIScreen.main.bounds.width * 0.85)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .ignoresSafeArea(edges: .bottom)
                    .transition(.move(edge: .leading))
                    .zIndex(1)
            }
        }
        .overlay(alignment: .top) { ToastHost() }
    }

    private var tabShell: some View {
        TabView(selection: $selection) {
            FeedTabView(
                openDrawer: { withAnimation(.snappy(duration: 0.25)) { drawerOpen = true } },
                unreadNotifications: notificationStore.unreadCount,
                openNotifications: { selection = .activity }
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
            selection = .profile
            profilePath.append(route)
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
                moreRoute(route)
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
            HashtagFeedView(tag: tag, path: $profilePath)
        }
    }

    @ViewBuilder
    private func moreRoute(_ route: MoreRoute) -> some View {
        switch route {
        case .clubs:           ClubsListView(path: $profilePath)
        case .club(let id):    ClubDetailView(clubId: id, path: $profilePath)
        case .clubAdmin(let id): ClubAdminView(clubId: id)

        case .jobs:            JobsListView(path: $profilePath)
        case .job(let id):     JobDetailView(jobId: id, path: $profilePath)
        case .postJob:         PostJobView()
        case .jobApplications(let id): JobApplicationsView(jobId: id, path: $profilePath)
        case .jobCredits:      JobCreditsView()

        case .tools:           ToolsListView(path: $profilePath)
        case .tool(let id):    ToolDetailView(toolId: id, path: $profilePath)
        case .publishTool:     PublishToolView()
        case .innovation:      InnovationView(path: $profilePath)
        case .companies:       CompaniesListView(path: $profilePath)
        case .company(let id): CompanyProfileView(companyId: id, path: $profilePath)
        case .createCompany:
            CreateCompanyView { created in
                profilePath.removeLast()
                profilePath.append(MoreRoute.company(created.id))
            }

        case .ads:              AdsOfficeView(path: $profilePath)
        case .createAd:
            CampaignWizardView { campaign in
                // Pop the wizard, then push analytics for the freshly-launched
                // campaign so the user can monitor it immediately.
                profilePath.removeLast()
                _ = campaign
                profilePath.append(MoreRoute.ads)
            }
        case .premium:          PremiumView()
        case .revenueAnalytics: RevenueAnalyticsView(path: $profilePath)
        case .payouts:          PayoutsView(path: $profilePath)
        case .banking:          BankingDetailsView()

        case .saved:    SavedView(path: $profilePath)
        case .settings: SettingsView()
        case .support:  SupportView()

        case .financeOffice:       FinanceOfficeView(path: $profilePath)
        case .fundListing(let id): FundListingDetailView(id: id, path: $profilePath)
        case .createFunding:       CreateFundingView()
        case .myFundListings:      FinanceOfficeView(path: $profilePath, mineOnly: true)

        case .services:            ServicesView()
        case .videos:              VideosView()
        case .manageProjects:      ManageProjectsView(path: $profilePath)
        }
    }

    @ToolbarContentBuilder
    private var profileToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button { withAnimation(.snappy(duration: 0.25)) { drawerOpen = true } } label: {
                Image(systemName: "line.3.horizontal").foregroundStyle(.lokipsInk)
            }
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
                    } label: { Label("Services", systemImage: "wrench.and.screwdriver.fill") }
                    Button {
                        profilePath.append(MoreRoute.innovation)
                    } label: { Label("Innovation", systemImage: "lightbulb.fill") }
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
                    } label: { Label("Revenue & Analytics", systemImage: "chart.bar.fill") }
                    Button {
                        profilePath.append(MoreRoute.payouts)
                    } label: { Label("Payouts", systemImage: "indianrupeesign.circle.fill") }
                    Button {
                        profilePath.append(MoreRoute.premium)
                    } label: { Label("Premium", systemImage: "crown.fill") }
                }
                Section("Library") {
                    Button {
                        profilePath.append(MoreRoute.saved)
                    } label: { Label("Saved", systemImage: "bookmark.fill") }
                }
                Section("App") {
                    Button {
                        profilePath.append(MoreRoute.settings)
                    } label: { Label("Settings", systemImage: "gearshape.fill") }
                    Button {
                        profilePath.append(MoreRoute.support)
                    } label: { Label("Help & Support", systemImage: "questionmark.circle.fill") }
                }
                Divider()
                Button(role: .destructive) {
                    Task { await authStore.signOut() }
                } label: { Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right") }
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
             .follow, .followRequest, .followAccepted, .collaborationRequest, .unknown:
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
