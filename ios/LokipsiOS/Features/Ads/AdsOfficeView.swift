import SwiftUI

/// "Ads Office" — list of the user's campaigns + entry into the create
/// wizard. Tap a card → CampaignAnalyticsView.
struct AdsOfficeView: View {
    @Binding var path: NavigationPath

    @State private var campaigns: [AdCampaign] = []
    @State private var isLoading = false
    @State private var error: APIError?
    @State private var showWizard = false

    private let service = AdService()

    var body: some View {
        Group {
            if isLoading && campaigns.isEmpty {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if campaigns.isEmpty {
                EmptyStateView(
                    systemImage: "megaphone",
                    title: "No campaigns yet",
                    message: BuildConfig.purchasesEnabled
                        ? "Launch your first ad campaign in a few taps."
                        : "Campaigns are created on desktop. Active campaigns appear here.",
                    action: BuildConfig.purchasesEnabled ? ("Create campaign", { showWizard = true }) : nil
                )
            } else {
                List {
                    Section {
                        summaryRow
                            .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
                            .listRowBackground(Color.clear)
                    }
                    Section("\(campaigns.count) campaign\(campaigns.count == 1 ? "" : "s")") {
                        ForEach(campaigns) { campaign in
                            Button {
                                analyticsCampaign = campaign
                            } label: {
                                row(for: campaign)
                            }
                            // Without this the default list-button style tints
                            // the whole label blue; Android's row is a plain
                            // clickable Column with ink text.
                            .buttonStyle(.plain)
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Ads Office")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if BuildConfig.purchasesEnabled {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showWizard = true } label: {
                        Image(systemName: "plus.app")
                    }
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showWizard) {
            NavigationStack {
                CampaignWizardView { created in
                    campaigns.insert(created, at: 0)
                    showWizard = false
                }
            }
        }
        .sheet(item: $analyticsCampaign) { campaign in
            NavigationStack {
                CampaignAnalyticsView(campaign: campaign)
            }
        }
    }

    @State private var analyticsCampaign: AdCampaign?

    // Roll-up header — mirrors Android AdsOfficeScreen's Active / Total / Spent row.
    private var summaryRow: some View {
        let active = campaigns.filter { $0.status == .active }.count
        let total = campaigns.count
        let spent = campaigns.reduce(0) { $0 + $1.amount }
        return HStack(spacing: 10) {
            summaryStat("Active", "\(active)", accent: true)
            summaryStat("Total", "\(total)")
            summaryStat("Spent", "₹\(spent.formatted())")
        }
    }

    private func summaryStat(_ label: String, _ value: String, accent: Bool = false) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(LokipsFont.sans(20, .bold))
                .foregroundStyle(accent ? .lokipsBlue : .lokipsInk)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(label.uppercased())
                .font(LokipsFont.sans(11))
                .foregroundStyle(.lokipsMuted)
        }
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .background(accent ? Color.lokipsBlue.opacity(0.08) : Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func row(for campaign: AdCampaign) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(prettyType(campaign.type))
                    .font(LokipsFont.sans(15, .semibold))
                    .foregroundStyle(.lokipsInk)
                Spacer()
                statusBadge(campaign.status)
            }
            HStack(spacing: 12) {
                Label("₹\(campaign.amount)", systemImage: "indianrupeesign.circle")
                    .font(.system(size: 13))
                    .foregroundStyle(.lokipsMuted)
                Label("\(campaign.durationDays)d", systemImage: "calendar")
                    .font(.system(size: 13))
                    .foregroundStyle(.lokipsMuted)
                if let goal = campaign.goal {
                    Text(prettyGoal(goal))
                        .font(LokipsFont.sans(11, .medium))
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(Color.lokipsBlue.opacity(0.12))
                        .foregroundStyle(.lokipsBlue)
                        .clipShape(Capsule())
                }
            }
            Text("Created \(RelativeTime.short(fromUnixMs: campaign.createdAt))")
                .font(.system(size: 11))
                .foregroundStyle(.lokipsMuted)
        }
    }

    private func statusBadge(_ status: AdStatus) -> some View {
        Text(status.rawValue.capitalized)
            .font(LokipsFont.sans(11, .bold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color(for: status).opacity(0.15))
            .foregroundStyle(color(for: status))
            .clipShape(Capsule())
    }

    private func color(for status: AdStatus) -> Color {
        switch status {
        case .active: return .green
        case .paused: return .orange
        case .draft: return .gray
        }
    }

    private func prettyType(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed:    return "Social Feed"
        case .webNetwork:    return "Web Network"
        case .videos:        return "Video Ads"
        case .clubs:         return "Clubs"
        case .financeOffice: return "Finance Office"
        case .profile:       return "Profile Enrichment"
        }
    }

    /// Goal label — mirrors web GOAL_NAMES (src/pages/AdsOffice.tsx:43-47).
    private func prettyGoal(_ goal: AdGoal) -> String {
        switch goal {
        case .profileVisit: return "Profile Visits"
        case .websiteVisit: return "Website Visits"
        case .message:      return "Messages"
        }
    }

    private func load() async {
        isLoading = campaigns.isEmpty
        defer { isLoading = false }
        do { campaigns = try await service.myCampaigns() }
        catch let err as APIError { error = err }
        catch {}
    }
}
