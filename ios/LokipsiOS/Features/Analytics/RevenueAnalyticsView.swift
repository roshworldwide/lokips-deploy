import SwiftUI

/// Creator dashboard. Mirrors web's `/revenue-analytics`. Two backend
/// endpoints feed it: `/analytics/dashboard` (overview + top posts) and
/// `/analytics/revenue` (estimated revenue).
struct RevenueAnalyticsView: View {
    @Binding var path: NavigationPath

    @State private var dashboard: AnalyticsDashboard?
    @State private var revenue: RevenueSummary?
    @State private var isLoading = false

    private let service = AnalyticsService()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                revenueHero
                overviewGrid
                topPostsSection
            }
            .padding(20)
        }
        .navigationTitle("Revenue & Analytics")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { path.append(MoreRoute.payouts) } label: {
                    Label("Payouts", systemImage: "indianrupeesign.circle")
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    // MARK: - Hero

    private var revenueHero: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Estimated revenue").font(.system(size: 13)).foregroundStyle(.secondary)
            Text("₹\(estimatedINRString)")
                .font(.system(size: 36, weight: .heavy))
            if let r = revenue {
                Text("\(r.posts.impressions) post · \(r.ads.impressions) ad impressions")
                    .font(.system(size: 13))
                    .foregroundStyle(.secondary)
            } else if isLoading {
                ProgressView().padding(.top, 2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(
            LinearGradient(
                colors: [.purple.opacity(0.15), .blue.opacity(0.10)],
                startPoint: .topLeading, endPoint: .bottomTrailing
            )
        )
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    private var estimatedINRString: String {
        guard let r = revenue else { return "—" }
        return String(format: "%.2f", r.total.estimatedInr)
    }

    // MARK: - Overview grid

    private var overviewGrid: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Overview").font(.system(size: 16, weight: .bold))
            let o = dashboard?.overview
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                statTile("Posts",        CompactNumber.format(o?.totalPosts ?? 0),       icon: "text.bubble", color: .blue)
                statTile("Likes",        CompactNumber.format(o?.totalLikes ?? 0),       icon: "heart.fill",  color: .pink)
                statTile("Reposts",      CompactNumber.format(o?.totalReposts ?? 0),     icon: "arrow.2.squarepath", color: .green)
                statTile("Impressions",  CompactNumber.format(o?.totalImpressions ?? 0), icon: "eye.fill",    color: .purple)
                statTile("Followers",    CompactNumber.format(o?.totalFollowers ?? 0),   icon: "person.2.fill", color: .indigo)
                statTile("Profile views", CompactNumber.format(o?.profileViews ?? 0),    icon: "person.crop.square.filled.and.at.rectangle", color: .teal)
            }
        }
    }

    private func statTile(_ label: String, _ value: String, icon: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icon).foregroundStyle(color)
            Text(value).font(.system(size: 22, weight: .bold))
            Text(label).font(.system(size: 12)).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.systemGray6))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Top posts

    @ViewBuilder
    private var topPostsSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Top posts").font(.system(size: 16, weight: .bold))
            if let top = dashboard?.topPosts, !top.isEmpty {
                ForEach(top) { post in
                    Button { path.append(FeedTabView.Route.post(post.id)) } label: {
                        topPostRow(post)
                    }
                    .buttonStyle(.plain)
                }
            } else if !isLoading {
                Text("No posts yet — share something to see it here.")
                    .font(.system(size: 13)).foregroundStyle(.secondary)
            }
        }
    }

    private func topPostRow(_ post: AnalyticsDashboard.TopPost) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(post.content)
                .font(.system(size: 14))
                .lineLimit(3)
                .foregroundStyle(Color(.label))
            HStack(spacing: 14) {
                Label("\(CompactNumber.format(post.likes))", systemImage: "heart.fill")
                    .font(.system(size: 12)).foregroundStyle(.pink)
                Label("\(CompactNumber.format(post.impressions))", systemImage: "eye.fill")
                    .font(.system(size: 12)).foregroundStyle(.purple)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.systemGray6))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - Loading

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let d = try? service.dashboard()
        async let r = try? service.revenue()
        let (dash, rev) = await (d, r)
        dashboard = dash
        revenue = rev
    }
}
