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

            profileTab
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
        .overlay(alignment: .top) { ToastHost() }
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
        case .companies:       comingSoonView(for: route)  // No list endpoint server-side
        case .company(let id): CompanyProfileView(companyId: id, path: $profilePath)
        case .createCompany:
            CreateCompanyView { created in
                profilePath.removeLast()
                profilePath.append(MoreRoute.company(created.id))
            }

        case .ads:              AdsOfficeView(path: $profilePath)
        case .createAd:         comingSoonView(for: route)  // Reach via AdsOfficeView's + button
        case .premium:          PremiumView()
        case .revenueAnalytics: RevenueAnalyticsView(path: $profilePath)
        case .payouts:          PayoutsView(path: $profilePath)
        case .banking:          BankingDetailsView()

        case .saved:    SavedView(path: $profilePath)
        case .settings: SettingsView()
        case .support:  SupportView()
        }
    }

    @ToolbarContentBuilder
    private var profileToolbar: some ToolbarContent {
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
                        profilePath.append(MoreRoute.createCompany)
                    } label: { Label("Create company", systemImage: "building.2.fill") }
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
                Image(systemName: "line.3.horizontal")
            }
        }
    }

    private func comingSoonView(for route: MoreRoute) -> some View {
        let (title, phase) = labelForComingSoon(route)
        return EmptyStateView(
            systemImage: "hammer.fill",
            title: title,
            message: "Lands in \(phase). The route is wired so it can drop in without restructuring."
        )
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func labelForComingSoon(_ route: MoreRoute) -> (String, String) {
        switch route {
        case .tools, .tool, .publishTool:          return ("Tools", "P6")
        case .innovation:                           return ("Innovation", "P6")
        case .companies, .createCompany:            return ("Companies", "P6")
        case .ads, .createAd:                       return ("Ads", "P7")
        case .premium:                              return ("Premium", "P7")
        case .revenueAnalytics:                     return ("Revenue", "P7")
        case .payouts, .banking:                    return ("Payouts", "P7")
        case .saved:                                return ("Saved", "P8")
        case .settings:                             return ("Settings", "P8")
        case .support:                              return ("Support", "P8")
        default:                                    return ("Coming soon", "P6+")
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
             .follow, .followRequest, .followAccepted, .collaborationRequest:
            selection = .activity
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
