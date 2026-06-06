import SwiftUI

/// Premium subscription screen. Three tiers: Basic (free), Portfolio,
/// Bureaucrat. Subscribe/cancel is mock per the backend; we surface the
/// current state via /premium/me and let the user upgrade or cancel.
struct PremiumView: View {
    @Environment(\.authStore) private var authStore

    @State private var status: PremiumStatus?
    @State private var isLoading = false
    @State private var processingTier: SubscriptionTier?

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
            }
            .padding(20)
        }
        .navigationTitle("Premium")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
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
                    // App Store 3.1.1 (Option B): no in-app purchase CTA for digital goods.
                    Text("Not available in this version")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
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
