import SwiftUI

private let statBlue = Color(hex: 0x1D9BF0)
private let statGreen = Color(hex: 0x00BA7C)
private let statPurple = Color(hex: 0x7856FF)
private let statusAmber = Color(hex: 0xF57F17)

private func grouped(_ n: Int) -> String {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    return f.string(from: NSNumber(value: n)) ?? "\(n)"
}

/// One campaign's running totals — impressions / clicks / CTR plus a status
/// segmented control to pause/resume. Copy mirrors the Android
/// `CampaignAnalyticsScreen`.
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
                statsRows
                statusControl
            }
            .padding(20)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Campaign Analytics")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Done") { dismiss() }
                    .font(LokipsFont.sans(16, .semibold))
                    .foregroundStyle(.lokipsBlue)
            }
        }
        .task { await loadSummary() }
    }

    private var header: some View {
        let subTypeSuffix = campaign.subType.map { " — \($0.replacingOccurrences(of: "_", with: " "))" } ?? ""
        let active = campaign.status == .active
        return VStack(alignment: .leading, spacing: 6) {
            Text(prettyType(campaign.type) + subTypeSuffix)
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Text("₹\(grouped(campaign.amount)) · \(campaign.durationDays) \(campaign.durationDays == 1 ? "day" : "days")")
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
            HStack(spacing: 8) {
                Text(active ? "● Active" : "○ Pending Payment")
                    .font(LokipsFont.sans(11, .semibold))
                    .foregroundStyle(active ? statGreen : statusAmber)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 3)
                    .background((active ? statGreen : statusAmber).opacity(0.12))
                    .clipShape(Capsule())
                Text("Started \(RelativeTime.absolute(fromUnixMs: campaign.createdAt))")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
            }
        }
    }

    private var statsRows: some View {
        let ctrPercent = Int((summary?.ctr ?? 0) * 100)
        return VStack(spacing: 12) {
            HStack(spacing: 12) {
                statCard("Impressions", CompactNumber.format(summary?.impressions ?? 0), systemImage: "eye.fill", tint: statBlue)
                statCard("Clicks", CompactNumber.format(summary?.clicks ?? 0), systemImage: "cursorarrow.click", tint: statGreen)
            }
            HStack(spacing: 12) {
                statCard("CTR", "\(ctrPercent)%", systemImage: "percent", tint: statPurple)
                statCard("Budget Spent", "₹\(grouped(campaign.amount))", systemImage: "indianrupeesign", tint: statGreen)
            }
        }
    }

    private func statCard(_ label: String, _ value: String, systemImage: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: systemImage).foregroundStyle(tint)
            Text(value)
                .font(LokipsFont.sans(22, .bold))
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(label).font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var statusControl: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Status")
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.lokipsMuted)
            Picker("Status", selection: $status) {
                ForEach(AdStatus.allCases, id: \.self) { s in
                    Text(s.rawValue.capitalized).tag(s)
                }
            }
            .pickerStyle(.segmented)
            .disabled(isUpdating)
            .onChange(of: status) { old, new in
                guard old != new else { return }
                Task { await updateStatus(to: new, previous: old) }
            }
            if isUpdating { ProgressView() }
        }
    }

    private func prettyType(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed: return "Social Feed"
        case .webNetwork: return "Web Network"
        case .videos: return "Video Ads"
        case .clubs: return "Clubs"
        case .financeOffice: return "Finance Office"
        case .profile: return "Profile Enrichment"
        }
    }

    private func loadSummary() async {
        isLoading = true
        defer { isLoading = false }
        summary = try? await service.summary(for: campaign.id)
    }

    private func updateStatus(to status: AdStatus, previous: AdStatus) async {
        isUpdating = true
        defer { isUpdating = false }
        do {
            _ = try await service.update(campaign.id, UpdateAdCampaignPayload(status: status))
            ToastCenter.shared.show("Status updated", systemImage: "checkmark.circle.fill", tint: .green)
        } catch {
            // Revert on failure.
            self.status = previous
            if let err = error as? APIError {
                ToastCenter.shared.show(err.errorDescription ?? "Failed",
                                        systemImage: "exclamationmark.triangle.fill", tint: .red)
            }
        }
    }
}
