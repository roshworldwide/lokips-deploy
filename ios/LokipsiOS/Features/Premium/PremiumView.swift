import SwiftUI

/// Premium subscription screen. Three tiers: Basic (free), Portfolio,
/// Bureaucrat. Subscribe/cancel is mock per the backend; we surface the
/// current state via /premium/me and let the user upgrade or cancel.
struct PremiumView: View {
    @Environment(\.authStore) private var authStore

    @State private var status: PremiumStatus?
    @State private var isLoading = false
    @State private var processingTier: SubscriptionTier?
    @State private var activatedTier: SubscriptionTier?

    private let service = PremiumService()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header
                Picker("Billing", selection: $yearly) {
                    Text("Monthly").tag(false)
                    Text("Yearly").tag(true)
                }
                .pickerStyle(.segmented)
                ForEach(tiers, id: \.tier) { card in
                    tierCard(card)
                }
                if !BuildConfig.purchasesEnabled {
                    Text("Subscriptions are managed on the web. Plans you already have stay active here.")
                        .font(.footnote).foregroundStyle(.lokipsMuted)
                        .padding(.top, 8)
                }
                comparison
            }
            .padding(20)
        }
        .navigationTitle("Premium")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .alert("Plan Activated", isPresented: Binding(
            get: { activatedTier != nil },
            set: { if !$0 { activatedTier = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            if let t = activatedTier {
                Text("Your \(t.rawValue.capitalized) plan is now active.")
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Lokips Premium")
                .font(LokipsFont.sans(28, .bold))
            Text(currentTierDescription)
                .font(.system(size: 15))
                .foregroundStyle(.lokipsMuted)
        }
    }

    private var currentTierDescription: String {
        guard let status else { return "Loading…" }
        switch status.tier {
        case .free:       return "You're on the Basic plan."
        case .portfolio:  return "You're on Portfolio — thanks for supporting Lokips."
        case .bureaucrat: return "You're on Bureaucrat — premium support enabled."
        }
    }

    // MARK: - Tier cards

    @State private var yearly = false
    @State private var compareKind = "individual"

    // MARK: - Comparison table (web `COMPARE_ROWS`)

    private struct CompareRow: Identifiable { let id = UUID(); let feature, free, portfolio, bureaucrat: String }

    private let compareIndividual: [CompareRow] = [
        .init(feature: "Web Network uploads", free: "3", portfolio: "6", bureaucrat: "10"),
        .init(feature: "Private uploads", free: "6", portfolio: "15", bureaucrat: "Unlimited"),
        .init(feature: "Per-project size", free: "200 MB", portfolio: "4 GB", bureaucrat: "5 GB"),
        .init(feature: "Collaboration limit", free: "10", portfolio: "20", bureaucrat: "Unlimited"),
        .init(feature: "Dev consultation", free: "—", portfolio: "1 call", bureaucrat: "3 calls"),
        .init(feature: "RPM boost", free: "—", portfolio: "+30%", bureaucrat: "+50%"),
        .init(feature: "Visibility", free: "Standard", portfolio: "Increased", bureaucrat: "Highest"),
        .init(feature: "Ads on social page", free: "Shown", portfolio: "Hidden", bureaucrat: "Hidden"),
        .init(feature: "Advertisement access", free: "—", portfolio: "✓", bureaucrat: "✓"),
        .init(feature: "Club ownerships", free: "0", portfolio: "2", bureaucrat: "Unlimited"),
        .init(feature: "Ad credits", free: "—", portfolio: "—", bureaucrat: "₹1,000"),
        .init(feature: "Free Hot Job Post", free: "—", portfolio: "—", bureaucrat: "1"),
        .init(feature: "Free Hot Application", free: "—", portfolio: "—", bureaucrat: "1"),
        .init(feature: "Dashboard analytics", free: "—", portfolio: "✓", bureaucrat: "✓"),
        .init(feature: "Crown icon", free: "—", portfolio: "Portfolio", bureaucrat: "Bureaucrat"),
        .init(feature: "Support", free: "Standard", portfolio: "Quick", bureaucrat: "Quick + Call back"),
    ]
    private let compareCompany: [CompareRow] = [
        .init(feature: "Visibility", free: "Standard", portfolio: "Increased", bureaucrat: "Highest"),
        .init(feature: "Job postings", free: "10 free", portfolio: "Unlimited", bureaucrat: "Unlimited"),
        .init(feature: "Hot Job Postings", free: "—", portfolio: "5", bureaucrat: "10"),
        .init(feature: "RPM", free: "Standard", portfolio: "+15%", bureaucrat: "+30%"),
        .init(feature: "Ad credits", free: "—", portfolio: "₹10,000", bureaucrat: "₹25,000"),
        .init(feature: "Club ownerships", free: "2", portfolio: "20", bureaucrat: "Unlimited"),
        .init(feature: "Ads on feed", free: "Shown", portfolio: "Hidden", bureaucrat: "Ad-free"),
        .init(feature: "Ask AI", free: "—", portfolio: "✓", bureaucrat: "✓"),
        .init(feature: "Startup consultation", free: "—", portfolio: "—", bureaucrat: "Free"),
        .init(feature: "Recruitment support", free: "—", portfolio: "—", bureaucrat: "✓"),
        .init(feature: "Analytics", free: "Basic", portfolio: "Advanced", bureaucrat: "Advanced"),
        .init(feature: "Crown icon", free: "—", portfolio: "Portfolio", bureaucrat: "Bureaucrat"),
        .init(feature: "Support", free: "Standard", portfolio: "Quick + Call", bureaucrat: "Quick + Call"),
    ]

    @ViewBuilder
    private var comparison: some View {
        let rows = compareKind == "company" ? compareCompany : compareIndividual
        VStack(alignment: .leading, spacing: 10) {
            Text("Compare plans").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk).padding(.top, 12)
            Picker("Kind", selection: $compareKind) {
                Text("Individual").tag("individual")
                Text("Company").tag("company")
            }.pickerStyle(.segmented)

            // Header
            compareRowView(.init(feature: "", free: "Free", portfolio: "Portfolio", bureaucrat: "Bureaucrat"), header: true)
            Divider().overlay(Color.lokipsBorder)
            ForEach(rows) { row in
                compareRowView(row, header: false)
                Divider().overlay(Color.lokipsBorder.opacity(0.5))
            }
        }
    }

    private func compareRowView(_ row: CompareRow, header: Bool) -> some View {
        HStack(spacing: 4) {
            Text(row.feature).font(LokipsFont.sans(11, header ? .bold : .medium))
                .foregroundStyle(header ? .lokipsMuted : .lokipsInk)
                .frame(maxWidth: .infinity, alignment: .leading)
            ForEach([row.free, row.portfolio, row.bureaucrat], id: \.self) { v in
                Text(v).font(LokipsFont.sans(11, header ? .bold : .regular))
                    .foregroundStyle(header ? .lokipsInk : .lokipsMuted)
                    .frame(width: 62, alignment: .center)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(.vertical, 6)
    }

    private struct TierCard {
        let tier: SubscriptionTier
        let title: String
        let monthlyINR: Int
        let yearlySaveINR: Int
        let highlights: [String]
        let color: Color

        func priceLabel(yearly: Bool) -> String {
            guard monthlyINR > 0 else { return "Free" }
            if yearly { return "₹\((monthlyINR * 12 - yearlySaveINR).formatted())/yr" }
            return "₹\(monthlyINR.formatted())/mo"
        }
        func savingLabel() -> String? {
            yearlySaveINR > 0 ? "Save ₹\(yearlySaveINR.formatted())/yr" : nil
        }
    }

    private var tiers: [TierCard] {
        [
            TierCard(
                tier: .free,
                title: "Basic",
                monthlyINR: 0,
                yearlySaveINR: 0,
                highlights: [
                    "All core features",
                    "Up to 10M impressions/mo",
                    "Standard support",
                ],
                color: .gray
            ),
            TierCard(
                tier: .portfolio,
                title: "Portfolio",
                monthlyINR: 499,
                yearlySaveINR: 500,
                highlights: [
                    "Everything in Basic",
                    "Verified badge",
                    "Up to 8M impressions/mo before higher revenue tier",
                    "Priority feed placement",
                ],
                color: .blue
            ),
            TierCard(
                tier: .bureaucrat,
                title: "Bureaucrat",
                monthlyINR: 1499,
                yearlySaveINR: 989,
                highlights: [
                    "Everything in Portfolio",
                    "Bureaucrat badge",
                    "Up to 6M impressions/mo before higher revenue tier",
                    "Dedicated success contact",
                    "Beta feature access",
                ],
                color: .purple
            ),
        ]
    }

    @ViewBuilder
    private func tierCard(_ card: TierCard) -> some View {
        let isCurrent = status?.tier == card.tier
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(card.title)
                    .font(LokipsFont.sans(18, .bold))
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text(card.priceLabel(yearly: yearly))
                        .font(LokipsFont.sans(16, .semibold))
                        .foregroundStyle(card.color)
                    if yearly, let saving = card.savingLabel() {
                        Text(saving).font(LokipsFont.sans(11, .semibold)).foregroundStyle(.lokipsSuccess)
                    }
                }
            }
            ForEach(card.highlights, id: \.self) { highlight in
                HStack(alignment: .top, spacing: 6) {
                    Image(systemName: "checkmark")
                        .font(LokipsFont.sans(11, .bold))
                        .foregroundStyle(card.color)
                        .frame(width: 14, height: 14)
                    Text(highlight).font(LokipsFont.sans(14))
                }
            }
            if isCurrent {
                Button {
                    if card.tier == .free {
                        // Already on free.
                    } else {
                        Task { await cancel() }
                    }
                } label: {
                    Text(card.tier == .free ? "Current plan" : "Cancel subscription")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.regular)
                .disabled(card.tier == .free || processingTier != nil)
                .tint(card.tier == .free ? .secondary : .red)
            } else if card.tier != .free {
                if BuildConfig.purchasesEnabled {
                    Button {
                        Task { await subscribe(to: card.tier) }
                    } label: {
                        HStack {
                            if processingTier == card.tier { ProgressView().tint(.white) }
                            Text("Upgrade").frame(maxWidth: .infinity)
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.regular)
                    .tint(card.color)
                    .disabled(processingTier != nil)
                } else {
                    // Activation popup (mock — mirrors the web's "plan activated").
                    Button {
                        activatedTier = card.tier
                    } label: {
                        Text("Upgrade").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.regular)
                    .tint(card.color)
                }
            }
        }
        .padding(16)
        .background(isCurrent ? card.color.opacity(0.08) : Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(isCurrent ? card.color : .clear, lineWidth: 2)
        )
    }

    // MARK: - Actions

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        status = try? await service.status()
    }

    private func subscribe(to tier: SubscriptionTier) async {
        processingTier = tier
        defer { processingTier = nil }
        do {
            // Create the order, then run it through checkout (dev auto-settles).
            let order = try await service.subscribe(to: tier)
            let outcome = await PaymentsService().settle(order)
            guard outcome == .paid else {
                ToastCenter.shared.show("Payment not completed",
                                      systemImage: "exclamationmark.triangle.fill", tint: .red)
                return
            }
            await load()
            Haptics.success()
            ToastCenter.shared.show("Upgraded to \(tier.rawValue.capitalized)",
                                   systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't upgrade",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }

    private func cancel() async {
        processingTier = .free  // any non-nil value to disable buttons
        defer { processingTier = nil }
        do {
            try await service.cancel()
            await load()
            ToastCenter.shared.show("Subscription cancelled",
                                  systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't cancel",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
