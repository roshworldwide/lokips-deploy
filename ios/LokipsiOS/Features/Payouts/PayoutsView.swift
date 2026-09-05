import SwiftUI

private let payoutOrange = Color(hex: 0xFF9500)
private let payoutGreen = Color(hex: 0x00BA7C)
private let payoutRed = Color(hex: 0xF4212E)

// Indian digit grouping (12,34,567) — matches Android `NumberFormat en-IN`.
private let inFormatter: NumberFormatter = {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    f.locale = Locale(identifier: "en_IN")
    return f
}()
private func fmtMoney(_ n: Double) -> String {
    inFormatter.string(from: NSNumber(value: Int(n.rounded(.down)))) ?? "0"
}

/// Payout history + withdrawal flow — port of the web `RevenueAnalytics.tsx`
/// `BankingSection` withdrawal card + payout history (mirrors the Android
/// `PayoutsScreen`). A banking summary (tap → BankingDetailsView), a withdrawal
/// card that requests the full estimated earnings after a confirmation dialog,
/// and the payout history list. A withdrawal is money-out, so it is NOT gated
/// by `purchasesEnabled`; instead it is gated on verified banking + the 30-day
/// cooldown (the server 400s otherwise).
struct PayoutsView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    @State private var payouts: [Payout] = []
    @State private var banking: BankingDetails?
    @State private var estimated = 0.0
    @State private var daysRemaining = 30
    @State private var canWithdraw = false
    @State private var isLoading = false
    @State private var showConfirm = false

    private let service = PayoutService()
    private let postService = PostService()

    var body: some View {
        Group {
            if isLoading && payouts.isEmpty && banking == nil {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                List {
                    bankingSection
                    // Withdrawal — only once banking is verified (mirrors web).
                    if banking?.verified == true {
                        withdrawalSection
                    }
                    payoutsSection
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Payouts")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .alert("Confirm Withdrawal", isPresented: $showConfirm) {
            Button("Cancel", role: .cancel) {}
            Button("Confirm") { Task { await request() } }
        } message: {
            Text("Estimated amount: ₹\(fmtMoney(estimated))\n\nEarnings will reset after withdrawal. Next withdrawal available in 30 days.")
        }
    }

    // MARK: - Banking

    @ViewBuilder
    private var bankingSection: some View {
        Section("Banking") {
            if let banking {
                Button {
                    path.append(MoreRoute.banking)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(banking.bankName).font(LokipsFont.sans(14, .semibold))
                            Text("•••• \(banking.accountLast4 ?? "")")
                                .font(LokipsFont.sans(13))
                                .foregroundStyle(.lokipsMuted)
                            Text(banking.holderName)
                                .font(LokipsFont.sans(12))
                                .foregroundStyle(.lokipsMuted)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(.lokipsMuted).font(.footnote)
                    }
                }
                .buttonStyle(.plain)
            } else {
                Button {
                    path.append(MoreRoute.banking)
                } label: {
                    Label("Add your banking details to enable withdrawals.",
                          systemImage: "creditcard.fill")
                        .font(LokipsFont.sans(15))
                        .foregroundStyle(.lokipsBlue)
                }
            }
        }
    }

    // MARK: - Withdrawal

    private var withdrawalSection: some View {
        Section("Withdrawal") {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text("₹\(fmtMoney(estimated))")
                        .font(LokipsFont.sans(22, .black))
                        .foregroundStyle(.lokipsInk)
                    Text(canWithdraw
                         ? "Available now"
                         : "Available in \(daysRemaining) day\(daysRemaining != 1 ? "s" : "")")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }
                Spacer()
                Button {
                    showConfirm = true
                } label: {
                    Text("Withdraw")
                        .font(LokipsFont.sans(14, .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 28)
                        .padding(.vertical, 11)
                        .background(canWithdraw ? Color.lokipsBlue : Color.lokipsMuted.opacity(0.3))
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
                .disabled(!canWithdraw)
            }
            .padding(.vertical, 4)
        }
    }

    // MARK: - History

    @ViewBuilder
    private var payoutsSection: some View {
        Section("Payout History") {
            if payouts.isEmpty {
                Text("No payouts yet.")
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
            } else {
                ForEach(payouts) { payout in
                    row(for: payout)
                }
            }
        }
    }

    private func row(for payout: Payout) -> some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text("₹\(payout.amount)").font(LokipsFont.sans(16, .bold))
                Text("Requested \(RelativeTime.short(fromUnixMs: payout.requestedAt))")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                if let bank = payout.bankName, let last4 = payout.accountLast4 {
                    Text("\(bank) •••• \(last4)")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }
            }
            Spacer()
            statusBadge(payout.status)
        }
    }

    private func statusBadge(_ status: Payout.PayoutStatus) -> some View {
        let (label, color): (String, Color) = {
            switch status {
            case .processing: return ("Processing", payoutOrange)
            case .completed:  return ("Completed", payoutGreen)
            case .rejected:   return ("Rejected", payoutRed)
            }
        }()
        return Text(label)
            .font(LokipsFont.sans(11, .bold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.15))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    // MARK: - Data

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        let user = authStore.user
        async let payoutsAsync = (try? service.list()) ?? []
        async let bankingAsync = (try? service.banking()) ?? nil
        let posts: [Post]
        if let user {
            posts = (try? await postService.postsByUser(user.id, cursor: nil, limit: 200).posts) ?? []
        } else {
            posts = []
        }
        let (payoutResults, bankingResults) = await (payoutsAsync, bankingAsync)

        // Estimated earnings — mirrors the analytics revenue computation
        // (video 24,285.71–42,500 / photo-text 300–500 per 1M impressions;
        // tool impressions are not exposed by the backend).
        let videoImpr = posts.filter { $0.mediaType == .video }.reduce(0) { $0 + $1.impressions }
        let photoTextImpr = posts.filter { $0.mediaType != .video }.reduce(0) { $0 + $1.impressions }
        let totalImpr = videoImpr + photoTextImpr
        let totalLow = Double(videoImpr) / 1_000_000.0 * 24_285.71 + Double(photoTextImpr) / 1_000_000.0 * 300.0
        let totalHigh = Double(videoImpr) / 1_000_000.0 * 42_500.0 + Double(photoTextImpr) / 1_000_000.0 * 500.0
        let est = (totalLow + totalHigh) / 2

        // Withdrawal timing — last completed payout, else 30d ago.
        let nowMs = Date().timeIntervalSince1970 * 1000
        let lastWithdrawal = payoutResults.first { $0.status == .completed }
            .map { Double($0.requestedAt) }
            ?? (nowMs - 30 * 24 * 60 * 60 * 1000)
        let daysInPeriod = Int(((nowMs - lastWithdrawal) / (24.0 * 60 * 60 * 1000)).rounded(.up))
        // TEST MODE — mirrors web (requiredFollowers=1, requiredImpressions=1).
        let isEligible = (user?.followers ?? 0) >= 1 && totalImpr >= 1

        payouts = payoutResults
        banking = bankingResults
        estimated = est
        daysRemaining = max(30 - daysInPeriod, 0)
        canWithdraw = daysInPeriod >= 30 && isEligible && bankingResults?.verified == true

        // The follower/impression bar being met is the spec's "hits payout
        // threshold" — reported independently of the 30-day window and the
        // banking check, which gate the withdrawal, not the eligibility.
        // trackOnce keeps it to one event per user per session rather than one
        // per visit to this screen.
        if isEligible {
            await Analytics.shared.trackOnce(
                .creatorEligibilityReached,
                key: authStore.user?.id ?? "self",
                ["tier": .string(authStore.user?.subscriptionTier.rawValue ?? "free")]
            )
        }
    }

    /// Withdraw the full estimated earnings (mirrors web `handleWithdraw`).
    private func request() async {
        let amount = Int(estimated.rounded())
        do {
            let payout = try await service.request(amount: amount)
            await Analytics.shared.track(.payoutRequested, ["amount": .double(Double(amount))])
            // Earnings reset after withdrawal; next available in 30 days.
            payouts.insert(payout, at: 0)
            daysRemaining = 30
            canWithdraw = false
            ToastCenter.shared.show("Withdrawal request submitted", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't request payout",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
