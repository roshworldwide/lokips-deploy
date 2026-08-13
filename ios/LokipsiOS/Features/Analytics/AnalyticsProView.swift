import SwiftUI

private let dashBlue = Color(hex: 0x1D9BF0)
private let dashGreen = Color(hex: 0x00BA7C)
private let dashPurple = Color(hex: 0x7C3AED)
private let dashPink = Color(hex: 0xF91880)
private let dashInk = Color(hex: 0x0F1419)

// Indian digit grouping (12,34,567) — matches Android `NumberFormat en-IN`.
private let inFormatter: NumberFormatter = {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    f.locale = Locale(identifier: "en_IN")
    return f
}()
private func grp(_ n: Int) -> String { inFormatter.string(from: NSNumber(value: n)) ?? "\(n)" }

/// Analytics Pro — port of the web `EnhancedDashboard.tsx` (mirrors the Android
/// `AnalyticsProScreen`). Renders the data-driven creator dashboard, or the
/// Company Analytics variant when the signed-in account is a company. Sections
/// whose source metrics the mobile backend does not yet expose (impression
/// time-series, best-time-to-post, company tool viewers) render explicit empty
/// states.
///
/// Reached via `MoreRoute.analyticsPro` (drawer More → Dashboard), mirroring
/// Android's `AnalyticsProRoute`.
struct AnalyticsProView: View {
    @Binding var path: NavigationPath

    var body: some View {
        SubscriberGate(path: $path) {
            AnalyticsProContent(path: $path)
        }
    }
}

private struct AnalyticsProContent: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    struct PostStat: Identifiable {
        let id: String
        let content: String
        let impressions: Int
        let likes: Int
        let comments: Int
        let reposts: Int
    }
    struct ToolStat: Identifiable {
        let id: String
        let name: String
        let likes: Int
        let comments: Int
    }
    struct Bar: Identifiable {
        let label: String
        let count: Int
        var id: String { label }
    }
    struct JobStat: Identifiable {
        let id: String
        let title: String
        let applications: Int
        let hired: Int
    }
    struct CampaignStat: Identifiable {
        let id: String
        let typeName: String
        let total: Int
        let active: Bool
    }
    struct Pipeline {
        var total = 0
        var reviewed = 0
        var shortlisted = 0
        var hired = 0
        var rejected = 0
    }

    struct UiState {
        var isLoading = false
        var loaded = false
        var isCompany = false
        var name = ""
        var username = ""
        var avatar: String?
        var isVerified = false
        var totalImpressions = 0
        var totalLikes = 0
        var totalReposts = 0
        var totalComments = 0
        var totalSaves = 0
        var totalPosts = 0
        var totalTools = 0
        var followerCount = 0
        var followingCount = 0
        var mutualCount = -1        // -1 = not available on backend
        var codeSnippets = 0
        var mediaPosts = 0
        var posts: [PostStat] = []
        var tools: [ToolStat] = []
        var profileViews: [ProfileVisit] = []
        var profileCompleteness = 0
        var missingProfileFields: [String] = []
        // Follower demographics (fetched follower list).
        var followerSample = 0
        var topIndustries: [Bar] = []
        var topRoles: [Bar] = []
        // Company-only.
        var jobs: [JobStat] = []
        var pipeline = Pipeline()
        var campaigns: [CampaignStat] = []
        var activeCampaigns = 0
        var totalAdSpend = 0

        var totalApplications: Int { jobs.reduce(0) { $0 + $1.applications } }
        var totalHires: Int { jobs.reduce(0) { $0 + $1.hired } }
    }

    @State private var ui = UiState()
    @State private var timeRange = 7
    @State private var showCompose = false
    @State private var showCreateClub = false
    @State private var showEditProfile = false

    private let analyticsService = AnalyticsService()
    private let postService = PostService()
    private let toolService = ToolService()
    private let userService = UserService()
    private let followService = FollowService()
    private let jobService = JobService()
    private let adService = AdService()

    private let timeRangeLabels: [Int: String] = [
        7: "Last 7 days", 14: "Last 14 days", 30: "Last 30 days", 90: "Last 90 days",
    ]

    var body: some View {
        Group {
            if ui.isLoading && !ui.loaded {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        let recentProfileViews = ui.profileViews.filter { $0.ts >= rangeStart(timeRange) }
                        overviewStatCards(recentProfileViews: recentProfileViews)
                        if ui.isCompany {
                            companySections(recentProfileViews: recentProfileViews)
                        } else {
                            userSections(recentProfileViews: recentProfileViews)
                        }
                        quickActionsRow
                    }
                    .padding(16)
                }
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle(ui.isCompany ? "Company Analytics" : "Analytics Pro")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    ForEach([7, 14, 30, 90], id: \.self) { d in
                        Button {
                            timeRange = d
                        } label: {
                            if d == timeRange {
                                Label(timeRangeLabels[d] ?? "", systemImage: "checkmark")
                            } else {
                                Text(timeRangeLabels[d] ?? "")
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 2) {
                        Text(timeRangeLabels[timeRange] ?? "Last 7 days")
                            .font(LokipsFont.sans(13, .semibold))
                        Image(systemName: "chevron.down").font(.system(size: 10, weight: .bold))
                    }
                    .foregroundStyle(.lokipsInk)
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showCompose) {
            NavigationStack { ComposePostView() }
        }
        .sheet(isPresented: $showCreateClub) {
            // CreateClubView never self-dismisses on success — both success
            // exits ("View Club" and the 3s auto-redirect) go through this
            // callback, so it has to close the sheet and land on the club
            // (Android MainScaffold.kt:427-435).
            NavigationStack {
                CreateClubView(onCreated: { club in
                    showCreateClub = false
                    path.append(MoreRoute.club(club.id))
                })
            }
        }
        .sheet(isPresented: $showEditProfile) {
            NavigationStack { EditProfileView() }
        }
    }

    private func rangeStart(_ days: Int) -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000) - Int64(days) * 24 * 60 * 60 * 1000
    }

    // MARK: - Overview stat cards

    @ViewBuilder
    private func overviewStatCards(recentProfileViews: [ProfileVisit]) -> some View {
        if ui.isCompany {
            HStack(spacing: 10) {
                statCard("👁️", "Impressions", grp(ui.totalImpressions))
                statCard("📨", "Applications", grp(ui.totalApplications))
            }
            HStack(spacing: 10) {
                statCard("✅", "Hires", grp(ui.totalHires))
                statCard("👥", "Followers", grp(ui.followerCount))
            }
            HStack(spacing: 10) {
                statCard("👤", "Profile Views", grp(recentProfileViews.count))
                statCard("💼", "Jobs Posted", grp(ui.jobs.count))
            }
            HStack(spacing: 10) {
                statCard("🔧", "Tools Published", grp(ui.totalTools))
                Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
            }
        } else {
            HStack(spacing: 10) {
                statCard("👁️", "Impressions", grp(ui.totalImpressions))
                statCard("♥️", "Likes", grp(ui.totalLikes))
            }
            HStack(spacing: 10) {
                statCard("👥", "Followers", grp(ui.followerCount))
                statCard("👤", "Profile Views", grp(recentProfileViews.count))
            }
        }
    }

    private func statCard(_ icon: String, _ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                Text(icon).font(.system(size: 14))
                Text(label).font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
            }
            Text(value)
                .font(LokipsFont.sans(22, .black))
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - User dashboard sections

    @ViewBuilder
    private func userSections(recentProfileViews: [ProfileVisit]) -> some View {
        dashSection("📈", "Impressions Over Time") {
            sectionEmpty("No impression data yet. Impressions are tracked when users view your content.")
        }

        dashSection("👀", "Who Viewed Your Profile") {
            let unique = uniqueViewers(recentProfileViews, limit: 10)
            if unique.isEmpty {
                sectionEmpty("No profile views recorded yet. Views are tracked when users visit your profile.")
            } else {
                ForEach(unique, id: \.ts) { v in
                    viewerRow(v)
                }
            }
        }

        dashSection("🔥", "Top Performing Posts") {
            if ui.posts.isEmpty {
                sectionEmpty("Publish posts to see performance analytics.")
            } else {
                let top = Array(
                    ui.posts
                        .sorted { ($0.impressions + $0.likes * 3) > ($1.impressions + $1.likes * 3) }
                        .prefix(5)
                )
                ForEach(Array(top.enumerated()), id: \.element.id) { i, p in
                    rankedPostRow(rank: i + 1, post: p)
                }
            }
        }

        dashSection("🔧", "Top Performing Tools") {
            if ui.tools.isEmpty {
                sectionEmpty("Publish tools on Web Network to see performance analytics.")
            } else {
                let top = Array(ui.tools.sorted { $0.likes > $1.likes }.prefix(5))
                ForEach(Array(top.enumerated()), id: \.element.id) { i, t in
                    rankedToolRow(rank: i + 1, tool: t)
                }
            }
        }

        dashSection("👥", "Follower Analytics") {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 8) {
                    miniStat("Following", grp(ui.followingCount), dashBlue)
                    miniStat("Followers", grp(ui.followerCount), dashGreen)
                    miniStat("Mutual", ui.mutualCount >= 0 ? grp(ui.mutualCount) : "—", dashPurple)
                }
                if !ui.topIndustries.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Top Industries of Your Followers")
                            .font(LokipsFont.sans(12, .semibold))
                            .foregroundStyle(.lokipsMuted)
                        let maxCount = max(ui.topIndustries.map(\.count).max() ?? 1, 1)
                        ForEach(ui.topIndustries) { bar in
                            barRow(bar.label, bar.count, Double(bar.count) / Double(maxCount), dashBlue)
                        }
                    }
                }
            }
        }

        dashSection("📊", "Engagement Breakdown") {
            engagementBreakdown(
                likes: ui.totalLikes, comments: ui.totalComments,
                reposts: ui.totalReposts, saves: ui.totalSaves
            )
        }

        dashSection("⏰", "Best Time to Post") {
            sectionEmpty("Not enough data yet. Post more to see when your audience is most active.")
        }

        dashSection("🏢", "Companies Checking Your Tools") {
            sectionEmpty("When users from companies view your tools, they'll appear here.")
        }

        dashSection("📋", "Content Summary") {
            VStack(spacing: 8) {
                HStack(spacing: 8) {
                    miniStat("Total Posts", grp(ui.totalPosts), dashInk)
                    miniStat("Total Tools", grp(ui.totalTools), dashBlue)
                }
                HStack(spacing: 8) {
                    miniStat("Code Snippets", grp(ui.codeSnippets), dashPurple)
                    miniStat("Media Posts", grp(ui.mediaPosts), dashGreen)
                }
            }
        }
    }

    // MARK: - Company dashboard sections

    @ViewBuilder
    private func companySections(recentProfileViews: [ProfileVisit]) -> some View {
        // Company identity row
        HStack(spacing: 12) {
            UserAvatar(name: ui.name, imageURL: ui.avatar, size: 48)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 4) {
                    Text(ui.name)
                        .font(LokipsFont.sans(18, .black))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    if ui.isVerified {
                        Text("✔")
                            .font(LokipsFont.sans(14, .bold))
                            .foregroundStyle(.lokipsBlue)
                    }
                }
                Text("@\(ui.username)")
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
            }
        }

        dashSection("📈", "Brand Visibility") {
            HStack(spacing: 8) {
                miniStat("Impressions", grp(ui.totalImpressions), dashBlue)
                miniStat("Profile Views", grp(recentProfileViews.count), dashGreen)
                miniStat("Followers", grp(ui.followerCount), dashPurple)
            }
        }

        dashSection("💼", "Job Posting Performance") {
            if ui.jobs.isEmpty {
                sectionEmpty("Post jobs to see hiring analytics.")
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(ui.jobs) { j in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(j.title)
                                .font(LokipsFont.sans(14, .semibold))
                                .foregroundStyle(.lokipsInk)
                                .lineLimit(1)
                            HStack(spacing: 12) {
                                Text("📨 \(grp(j.applications)) applications")
                                    .font(LokipsFont.sans(12))
                                    .foregroundStyle(.lokipsMuted)
                                Text("✅ \(grp(j.hired)) hired")
                                    .font(LokipsFont.sans(12))
                                    .foregroundStyle(.lokipsMuted)
                            }
                        }
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
        }

        dashSection("📊", "Applicant Pipeline") {
            let p = ui.pipeline
            if p.total == 0 {
                sectionEmpty("No applications yet. Post jobs to start receiving applications.")
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    pipelineBar("Applied", p.total, p.total, .lokipsMuted)
                    pipelineBar("Reviewed", p.reviewed, p.total, dashBlue)
                    pipelineBar("Shortlisted", p.shortlisted, p.total, Color(hex: 0xF97316))
                    pipelineBar("Hired", p.hired, p.total, Color(hex: 0x2E7D32))
                    pipelineBar("Rejected", p.rejected, p.total, Color(hex: 0xDC2626))
                    HStack {
                        Text("Application to Hire rate")
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
                        Spacer()
                        Text(String(format: "%.1f%%", p.total > 0 ? Double(p.hired) * 100.0 / Double(p.total) : 0.0))
                            .font(LokipsFont.sans(13, .bold))
                            .foregroundStyle(.lokipsInk)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            }
        }

        dashSection("👀", "Who's Checking Your Company") {
            let unique = uniqueViewers(recentProfileViews, limit: 10)
            if unique.isEmpty {
                sectionEmpty("When users visit your company profile, they'll appear here.")
            } else {
                ForEach(unique, id: \.ts) { v in
                    viewerRow(v)
                }
            }
        }

        dashSection("🔧", "Published Tools Performance") {
            if ui.tools.isEmpty {
                sectionEmpty("Publish tools on Web Network to track their performance.")
            } else {
                let top = Array(ui.tools.sorted { $0.likes > $1.likes }.prefix(5))
                ForEach(Array(top.enumerated()), id: \.element.id) { i, t in
                    rankedToolRow(rank: i + 1, tool: t)
                }
            }
        }

        dashSection("👥", "Follower Demographics") {
            if ui.followerSample == 0 {
                sectionEmpty("Grow your followers to see demographic insights.")
            } else {
                VStack(alignment: .leading, spacing: 16) {
                    if !ui.topIndustries.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("By Industry")
                                .font(LokipsFont.sans(12, .semibold))
                                .foregroundStyle(.lokipsMuted)
                            let maxCount = max(ui.topIndustries.map(\.count).max() ?? 1, 1)
                            ForEach(ui.topIndustries) { bar in
                                barRow(bar.label, bar.count, Double(bar.count) / Double(maxCount), dashBlue)
                            }
                        }
                    }
                    if !ui.topRoles.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("By Role")
                                .font(LokipsFont.sans(12, .semibold))
                                .foregroundStyle(.lokipsMuted)
                            let maxCount = max(ui.topRoles.map(\.count).max() ?? 1, 1)
                            ForEach(ui.topRoles) { bar in
                                barRow(bar.label, bar.count, Double(bar.count) / Double(maxCount), dashPurple)
                            }
                        }
                    }
                    VStack(spacing: 4) {
                        HStack {
                            Text("Total Followers")
                                .font(LokipsFont.sans(13))
                                .foregroundStyle(.lokipsMuted)
                            Spacer()
                            Text(grp(ui.followerCount))
                                .font(LokipsFont.sans(16, .black))
                                .foregroundStyle(.lokipsInk)
                        }
                        HStack {
                            Text("Following")
                                .font(LokipsFont.sans(13))
                                .foregroundStyle(.lokipsMuted)
                            Spacer()
                            Text(grp(ui.followingCount))
                                .font(LokipsFont.sans(16, .black))
                                .foregroundStyle(.lokipsInk)
                        }
                    }
                    .padding(14)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            }
        }

        dashSection("💰", "Fundraising Analytics") {
            sectionEmpty("Create a fundraising listing in Finance Office to track investor interest.")
        }

        dashSection("📢", "Ad Campaign Performance") {
            if ui.campaigns.isEmpty {
                sectionEmpty("Create ad campaigns in Ads Office to track performance.")
            } else {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 8) {
                        miniStat("Active", grp(ui.activeCampaigns), dashInk)
                        miniStat("Total Spend", "₹\(grp(ui.totalAdSpend))", dashBlue)
                    }
                    VStack(spacing: 0) {
                        ForEach(ui.campaigns) { c in
                            HStack(spacing: 8) {
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(c.typeName)
                                        .font(LokipsFont.sans(13, .semibold))
                                        .foregroundStyle(.lokipsInk)
                                    Text("₹\(grp(c.total))")
                                        .font(LokipsFont.sans(11))
                                        .foregroundStyle(.lokipsMuted)
                                }
                                Spacer()
                                statusPill(c.active ? "Active" : "Pending", active: c.active)
                            }
                            .padding(.vertical, 8)
                        }
                    }
                }
            }
        }

        dashSection("📋", "Content Performance") {
            if ui.posts.isEmpty {
                sectionEmpty("Publish posts to see content performance.")
            } else {
                let totalEngagement = ui.posts.reduce(0) { $0 + $1.likes + $1.comments + $1.reposts }
                let totalImp = ui.posts.reduce(0) { $0 + $1.impressions }
                let rate = totalImp > 0 ? Double(totalEngagement) * 100.0 / Double(totalImp) : 0.0
                HStack(spacing: 8) {
                    miniStat("Total Posts", grp(ui.totalPosts), dashInk)
                    miniStat("Engagement Rate", String(format: "%.1f%%", rate), dashBlue)
                    miniStat("Total Engagement", grp(totalEngagement), dashGreen)
                }
            }
        }

        dashSection("✅", "Company Profile Completeness") {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) {
                    GeometryReader { geo in
                        let barColor: Color = ui.profileCompleteness >= 80
                            ? Color(hex: 0x2E7D32)
                            : (ui.profileCompleteness >= 50 ? Color(hex: 0xF97316) : Color(hex: 0xDC2626))
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.lokipsHover)
                            Capsule().fill(barColor)
                                .frame(width: geo.size.width * Double(ui.profileCompleteness) / 100.0)
                        }
                    }
                    .frame(height: 10)
                    Text("\(ui.profileCompleteness)%")
                        .font(LokipsFont.sans(16, .black))
                        .foregroundStyle(.lokipsInk)
                }
                if !ui.missingProfileFields.isEmpty {
                    Text("Missing:")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(ui.missingProfileFields, id: \.self) { f in
                                Text(f)
                                    .font(LokipsFont.sans(12))
                                    .foregroundStyle(Color(hex: 0xDC2626))
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 4)
                                    .background(Color(hex: 0xFFF5F5))
                                    .clipShape(Capsule())
                            }
                        }
                    }
                }
            }
        }
    }

    private func pipelineBar(_ label: String, _ count: Int, _ total: Int, _ color: Color) -> some View {
        let pct = total > 0 ? min(max(Double(count) / Double(total), 0), 1) : 0
        return VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(label)
                    .font(LokipsFont.sans(13, .medium))
                    .foregroundStyle(.lokipsInk)
                Spacer()
                Text(grp(count))
                    .font(LokipsFont.sans(13, .bold))
                    .foregroundStyle(color)
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.lokipsHover)
                    Capsule().fill(color)
                        .frame(width: geo.size.width * max(pct, 0.02))
                }
            }
            .frame(height: 8)
        }
    }

    private func statusPill(_ text: String, active: Bool) -> some View {
        Text(text)
            .font(LokipsFont.sans(11, .semibold))
            .foregroundStyle(active ? Color(hex: 0x2E7D32) : Color(hex: 0xF57F17))
            .padding(.horizontal, 10)
            .padding(.vertical, 3)
            .background(active ? Color(hex: 0xE8F5E9) : Color(hex: 0xFFF8E1))
            .clipShape(Capsule())
    }

    private func barRow(_ label: String, _ count: Int, _ fraction: Double, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(label)
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(1)
                Spacer()
                Text(grp(count))
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.lokipsHover)
                    Capsule().fill(color)
                        .frame(width: geo.size.width * min(max(fraction, 0), 1))
                }
            }
            .frame(height: 6)
        }
    }

    // MARK: - Reusable pieces

    private func dashSection<Content: View>(
        _ icon: String, _ title: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 6) {
                Text(icon).font(.system(size: 16))
                Text(title)
                    .font(LokipsFont.sans(16, .bold))
                    .foregroundStyle(.lokipsInk)
            }
            VStack(alignment: .leading, spacing: 0) {
                content()
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.lokipsSurface)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
    }

    private func sectionEmpty(_ text: String) -> some View {
        Text(text)
            .font(LokipsFont.sans(13))
            .foregroundStyle(.lokipsMuted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 12)
    }

    private func miniStat(_ label: String, _ value: String, _ color: Color) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(LokipsFont.sans(22, .black))
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
            Text(label)
                .font(LokipsFont.sans(11))
                .foregroundStyle(.lokipsMuted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .padding(12)
        .frame(maxWidth: .infinity)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func viewerRow(_ v: ProfileVisit) -> some View {
        HStack(spacing: 10) {
            let viewer = v.viewer
            UserAvatar(name: viewer?.name ?? "?", imageURL: viewer?.avatar, size: 36)
            VStack(alignment: .leading, spacing: 0) {
                Text(viewer?.name ?? "")
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(1)
                Text("@\(viewer?.username ?? "")")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
                    .lineLimit(1)
            }
            Spacer()
            Text(RelativeTime.short(fromUnixMs: v.ts))
                .font(LokipsFont.sans(11))
                .foregroundStyle(.lokipsMuted)
        }
        .padding(.vertical, 6)
    }

    private func rankedPostRow(rank: Int, post: PostStat) -> some View {
        Button {
            path.append(FeedTabView.Route.post(post.id))
        } label: {
            HStack(alignment: .top, spacing: 12) {
                rankBadge(rank, highlight: rank <= 3, color: .lokipsInk)
                VStack(alignment: .leading, spacing: 4) {
                    Text(post.content.isEmpty ? "Media post" : post.content)
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(1)
                    HStack(spacing: 12) {
                        Text("👁️ \(grp(post.impressions))").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        Text("♥️ \(grp(post.likes))").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        Text("💬 \(grp(post.comments))").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        Text("🔄 \(grp(post.reposts))").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.vertical, 6)
        }
        .buttonStyle(.plain)
    }

    private func rankedToolRow(rank: Int, tool: ToolStat) -> some View {
        HStack(alignment: .top, spacing: 12) {
            rankBadge(rank, highlight: rank <= 3, color: .lokipsBlue)
            VStack(alignment: .leading, spacing: 4) {
                Text(tool.name)
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(1)
                HStack(spacing: 12) {
                    Text("♥️ \(grp(tool.likes))").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    Text("💬 \(grp(tool.comments))").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 6)
    }

    private func rankBadge(_ rank: Int, highlight: Bool, color: Color) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12)
                .fill(highlight ? color : Color.lokipsHover)
                .frame(width: 24, height: 24)
            Text("\(rank)")
                .font(LokipsFont.sans(12, .bold))
                .foregroundStyle(highlight ? Color.lokipsBackground : Color.lokipsMuted)
        }
    }

    @ViewBuilder
    private func engagementBreakdown(likes: Int, comments: Int, reposts: Int, saves: Int) -> some View {
        let total = likes + comments + reposts + saves
        if total == 0 {
            sectionEmpty("No engagement data yet.")
        } else {
            let rows: [(String, Int, Color)] = [
                ("Likes", likes, dashPink),
                ("Replies", comments, dashBlue),
                ("Reposts", reposts, dashGreen),
                ("Saves", saves, dashPurple),
            ].filter { $0.1 > 0 }
            VStack(alignment: .leading, spacing: 10) {
                GeometryReader { geo in
                    HStack(spacing: 0) {
                        ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                            row.2.frame(width: geo.size.width * Double(row.1) / Double(total))
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 6))
                }
                .frame(height: 12)
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    HStack(spacing: 8) {
                        RoundedRectangle(cornerRadius: 2).fill(row.2).frame(width: 10, height: 10)
                        Text(row.0)
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsInk)
                        Spacer()
                        Text(grp(row.1))
                            .font(LokipsFont.sans(13, .bold))
                            .foregroundStyle(.lokipsInk)
                        Text("\(row.1 * 100 / total)%")
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(.lokipsMuted)
                    }
                }
            }
        }
    }

    // MARK: - Quick actions

    private var quickActionsRow: some View {
        let actions: [(String, String, () -> Void)] = ui.isCompany
            ? [
                ("💼", "Post Job", { path.append(MoreRoute.postJob) }),
                ("🔧", "Publish Tool", { path.append(MoreRoute.publishTool) }),
                ("✏️", "New Post", { showCompose = true }),
                ("💰", "Raise Funds", { path.append(MoreRoute.premium) }),
                ("📢", "Create Ad", { path.append(MoreRoute.createAd) }),
                ("🏢", "Edit Profile", { showEditProfile = true }),
            ]
            : [
                ("✏️", "New Post", { showCompose = true }),
                ("🔧", "Publish Tool", { path.append(MoreRoute.publishTool) }),
                ("👥", "Create Club", { showCreateClub = true }),
                ("👤", "Edit Profile", { showEditProfile = true }),
                ("💰", "Raise Funds", { path.append(MoreRoute.premium) }),
                // Messages is a root tab on iOS — broadcast so MainTabView
                // switches to it (Android navigates to MessagesRoute).
                ("💬", "Messages", { NotificationCenter.default.post(name: .lokipsOpenConversation, object: nil) }),
            ]
        return VStack(alignment: .leading, spacing: 12) {
            Text("QUICK ACTIONS")
                .font(LokipsFont.sans(11, .medium))
                .foregroundStyle(.lokipsMuted)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Array(actions.enumerated()), id: \.offset) { _, action in
                        Button {
                            action.2()
                        } label: {
                            HStack(spacing: 6) {
                                Text(action.0).font(.system(size: 13))
                                Text(action.1)
                                    .font(LokipsFont.sans(13, .semibold))
                                    .foregroundStyle(.lokipsInk)
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                            .background(Color.lokipsSurface)
                            .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    // MARK: - Helpers

    /// Unique viewers (latest visit per viewer), newest first.
    private func uniqueViewers(_ views: [ProfileVisit], limit: Int) -> [ProfileVisit] {
        var latest: [String: ProfileVisit] = [:]
        for v in views {
            guard let viewer = v.viewer else { continue }
            if let existing = latest[viewer.id], existing.ts >= v.ts { continue }
            latest[viewer.id] = v
        }
        return Array(latest.values.sorted { $0.ts > $1.ts }.prefix(limit))
    }

    // MARK: - Data

    private func load() async {
        guard let user = authStore.user else { return }
        let isCompany = user.type == .company
        ui.isCompany = isCompany
        ui.isLoading = true
        defer { ui.isLoading = false }

        async let dashboardAsync = try? analyticsService.dashboard()
        async let postsAsync = (try? postService.postsByUser(user.id, cursor: nil, limit: 200).posts) ?? []
        async let toolsAsync = (try? toolService.list(ownerId: user.id, limit: 100)) ?? []
        async let profileViewsAsync = (try? userService.profileViews(forUserId: user.id)) ?? []
        async let followersAsync = (try? followService.followers(of: user.id)) ?? []
        let (dashboard, posts, tools, profileViews, followerUsers) =
            await (dashboardAsync, postsAsync, toolsAsync, profileViewsAsync, followersAsync)

        // Mutual = followers I also follow (session carries my following ids).
        let followingIds = Set(user.followingList)
        let mutual = followerUsers.isEmpty ? -1 : followerUsers.filter { followingIds.contains($0.id) }.count

        // Top industries of followers (comma-split, like web).
        var indMap: [String: Int] = [:]
        var indOrder: [String] = []
        for f in followerUsers {
            for raw in (f.industry ?? "").split(separator: ",") {
                let clean = raw.trimmingCharacters(in: .whitespaces)
                guard !clean.isEmpty else { continue }
                if indMap[clean] == nil { indOrder.append(clean) }
                indMap[clean, default: 0] += 1
            }
        }
        let topIndustries = indOrder
            .sorted { (indMap[$0] ?? 0) > (indMap[$1] ?? 0) }
            .prefix(5)
            .map { Bar(label: $0, count: indMap[$0] ?? 0) }

        var roleMap: [String: Int] = [:]
        var roleOrder: [String] = []
        for f in followerUsers {
            let role = (f.currentRole?.isEmpty == false) ? f.currentRole! : "Not specified"
            if roleMap[role] == nil { roleOrder.append(role) }
            roleMap[role, default: 0] += 1
        }
        let topRoles = roleOrder
            .sorted { (roleMap[$0] ?? 0) > (roleMap[$1] ?? 0) }
            .prefix(5)
            .map { Bar(label: $0, count: roleMap[$0] ?? 0) }

        // Company hiring + ad data.
        var jobStats: [JobStat] = []
        var pipeline = Pipeline()
        var campaignStats: [CampaignStat] = []
        var activeCampaigns = 0
        var totalAdSpend = 0
        if isCompany {
            let jobs = (try? await jobService.list(publisherId: user.id, limit: 50)) ?? []
            var allApps: [JobApplicationRow] = []
            var stats: [JobStat] = []
            for j in jobs {
                let apps = (try? await jobService.applications(forJob: j.id)) ?? []
                allApps.append(contentsOf: apps)
                stats.append(JobStat(
                    id: j.id, title: j.title,
                    applications: apps.count,
                    hired: apps.filter { $0.status == .accepted }.count
                ))
            }
            jobStats = stats.sorted { $0.applications > $1.applications }
            pipeline = Pipeline(
                total: allApps.count,
                reviewed: allApps.filter { $0.status != .pending }.count,
                shortlisted: allApps.filter { $0.status == .shortlisted }.count,
                hired: allApps.filter { $0.status == .accepted }.count,
                rejected: allApps.filter { $0.status == .rejected }.count
            )
            let campaigns = (try? await adService.myCampaigns()) ?? []
            let typeNames: [AdCampaignType: String] = [
                .socialFeed: "Social Feed",
                .webNetwork: "Web Network",
                .videos: "Video Ads",
                .clubs: "Clubs",
                .financeOffice: "Finance Office",
                .profile: "Profile",
            ]
            campaignStats = campaigns.prefix(5).map { c in
                CampaignStat(
                    id: c.id,
                    typeName: typeNames[c.type] ?? c.type.rawValue,
                    total: c.amount * c.durationDays,
                    active: c.status == .active
                )
            }
            activeCampaigns = campaigns.filter { $0.status == .active }.count
            totalAdSpend = campaigns.reduce(0) { $0 + $1.amount * $1.durationDays }
        }

        let overview = dashboard?.overview
        let fields: [(String, Bool)] = [
            ("Company Name", !user.name.isEmpty),
            ("Bio", !user.bio.isEmpty),
            ("Location", !(user.location ?? "").isEmpty),
            ("Website", !(user.website ?? "").isEmpty),
            ("Industry", !(user.industry ?? "").isEmpty),
            ("Team Size", !(user.companySize ?? "").isEmpty),
            ("Profile Picture", !(user.avatar ?? "").isEmpty),
            ("Verified", user.isVerified),
        ]
        let filled = fields.filter(\.1).count

        var next = ui
        next.isLoading = false
        next.loaded = true
        next.isCompany = isCompany
        next.name = user.name
        next.username = user.username
        next.avatar = user.avatar
        next.isVerified = user.isVerified
        next.totalImpressions = overview?.totalImpressions ?? posts.reduce(0) { $0 + $1.impressions }
        next.totalLikes = overview?.totalLikes ?? posts.reduce(0) { $0 + $1.likes }
        next.totalReposts = overview?.totalReposts ?? posts.reduce(0) { $0 + $1.reposts }
        next.totalComments = posts.reduce(0) { $0 + $1.comments }
        next.totalSaves = 0
        next.totalPosts = overview?.totalPosts ?? posts.count
        next.totalTools = overview?.totalTools ?? tools.count
        next.followerCount = overview?.totalFollowers ?? user.followers
        next.followingCount = user.following
        next.mutualCount = mutual
        next.codeSnippets = 0
        next.mediaPosts = posts.filter { !$0.media.isEmpty }.count
        next.posts = posts.map {
            PostStat(id: $0.id, content: $0.content, impressions: $0.impressions,
                     likes: $0.likes, comments: $0.comments, reposts: $0.reposts)
        }
        next.tools = tools.map {
            ToolStat(id: $0.id, name: $0.name, likes: $0.likes, comments: $0.comments)
        }
        next.profileViews = profileViews
        next.profileCompleteness = filled * 100 / fields.count
        next.missingProfileFields = fields.filter { !$0.1 }.map(\.0)
        next.followerSample = followerUsers.count
        next.topIndustries = Array(topIndustries)
        next.topRoles = Array(topRoles)
        next.jobs = jobStats
        next.pipeline = pipeline
        next.campaigns = campaignStats
        next.activeCampaigns = activeCampaigns
        next.totalAdSpend = totalAdSpend
        ui = next
    }
}
