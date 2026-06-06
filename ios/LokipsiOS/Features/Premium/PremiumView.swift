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
                ForEach(tiers, id: \.tier) { card in
                    tierCard(card)
                }
                Text("Payment is mocked in dev. In production this routes through Apple's in-app purchase or a server-side checkout.")
                    .font(.footnote).foregroundStyle(.secondary)
                    .padding(.top, 8)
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
                .font(.system(size: 28, weight: .bold))
            Text(currentTierDescription)
                .font(.system(size: 15))
                .foregroundStyle(.secondary)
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

    private struct TierCard {
        let tier: SubscriptionTier
        let title: String
        let price: String
        let highlights: [String]
        let color: Color
    }

    private var tiers: [TierCard] {
        [
            TierCard(
                tier: .free,
                title: "Basic",
                price: "Free",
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
                price: "₹499/mo",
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
                price: "₹1,499/mo",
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
                    .font(.system(size: 18, weight: .bold))
                Spacer()
                Text(card.price)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(card.color)
            }
            ForEach(card.highlights, id: \.self) { highlight in
                HStack(alignment: .top, spacing: 6) {
                    Image(systemName: "checkmark")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(card.color)
                        .frame(width: 14, height: 14)
                    Text(highlight).font(.system(size: 14))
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
            }
        }
        .padding(16)
        .background(isCurrent ? card.color.opacity(0.08) : Color(.systemGray6))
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
