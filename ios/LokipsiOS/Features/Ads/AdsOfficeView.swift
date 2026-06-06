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
                        : "Campaigns are created on the web. Active campaigns appear here.",
                    action: BuildConfig.purchasesEnabled ? ("Create campaign", { showWizard = true }) : nil
                )
            } else {
                List {
                    Section("\(campaigns.count) campaign\(campaigns.count == 1 ? "" : "s")") {
                        ForEach(campaigns) { campaign in
                            Button {
                                analyticsCampaign = campaign
                            } label: {
                                row(for: campaign)
                            }
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Ads")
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

    private func row(for campaign: AdCampaign) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(prettyType(campaign.type))
                    .font(LokipsFont.sans(15, .semibold))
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
        case .videos:        return "Videos"
        case .clubs:         return "Clubs"
        case .financeOffice: return "Finance Office"
        case .profile:       return "Profile"
        }
    }

    private func prettyGoal(_ goal: AdGoal) -> String {
        switch goal {
        case .profileVisit: return "Profile visit"
        case .websiteVisit: return "Website"
        case .message:      return "Message"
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
