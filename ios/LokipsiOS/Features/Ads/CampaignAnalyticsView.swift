import SwiftUI

/// Small modal showing one campaign's running totals — impressions, clicks,
/// CTR — plus quick controls to pause/resume.
struct CampaignAnalyticsView: View {
    let campaign: AdCampaign
    @Environment(\.dismiss) private var dismiss

    @State private var summary: AdCampaignSummary?
    @State private var isLoading = false
    @State private var status: AdStatus
    @State private var isUpdating = false

    private let service = AdService()

    init(campaign: AdCampaign) {
        self.campaign = campaign
        _status = State(initialValue: campaign.status)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header
                statsRow
                statusRow
            }
            .padding(20)
        }
        .navigationTitle("Campaign")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Done") { dismiss() }
            }
        }
        .task { await loadSummary() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(prettyType(campaign.type)).font(.system(size: 18, weight: .bold))
            Text("Daily ₹\(campaign.amount) · \(campaign.durationDays) days")
                .font(.system(size: 13))
                .foregroundStyle(.secondary)
            if let goal = campaign.goal {
                Text("Goal: \(prettyGoal(goal))")
                    .font(.system(size: 13))
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var statsRow: some View {
        HStack(spacing: 12) {
            statCard("Impressions", value: summary?.impressions ?? 0, systemImage: "eye.fill", tint: .blue)
            statCard("Clicks", value: summary?.clicks ?? 0, systemImage: "cursorarrow.click", tint: .green)
            statCard("CTR", value: ctrPercent, systemImage: "percent", tint: .purple, isPercent: true)
        }
    }

    private var ctrPercent: Int {
        Int((summary?.ctr ?? 0) * 100)
    }

    private func statCard(_ label: String, value: Int, systemImage: String, tint: Color, isPercent: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: systemImage).foregroundStyle(tint)
            Text(isPercent ? "\(value)%" : CompactNumber.format(value))
                .font(.system(size: 22, weight: .bold))
            Text(label).font(.system(size: 11)).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.systemGray6))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var statusRow: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Status").font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary)
            Picker("Status", selection: $status) {
                ForEach(AdStatus.allCases, id: \.self) { s in
                    Text(s.rawValue.capitalized).tag(s)
                }
            }
            .pickerStyle(.segmented)
            .onChange(of: status) { _, new in
                Task { await updateStatus(to: new) }
            }
            if isUpdating { ProgressView() }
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
        case .websiteVisit: return "Website visit"
        case .message:      return "Direct message"
        }
    }

    private func loadSummary() async {
        isLoading = true
        defer { isLoading = false }
        summary = try? await service.summary(for: campaign.id)
    }

    private func updateStatus(to status: AdStatus) async {
        isUpdating = true
        defer { isUpdating = false }
        do {
            _ = try await service.update(campaign.id, UpdateAdCampaignPayload(status: status))
            ToastCenter.shared.show("Status updated", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Failed",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
