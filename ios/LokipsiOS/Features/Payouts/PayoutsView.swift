import SwiftUI

/// Payout history + request flow. Two server endpoints feed it:
/// `/payouts/me` (list) and `/payouts/request` (POST). Requesting a payout
/// fails with a 400 if no banking details are saved — we surface that with
/// an inline action to set them up.
struct PayoutsView: View {
    @Binding var path: NavigationPath

    @State private var payouts: [Payout] = []
    @State private var banking: BankingDetails?
    @State private var isLoading = false
    @State private var showRequest = false

    private let service = PayoutService()

    var body: some View {
        Group {
            if isLoading && payouts.isEmpty && banking == nil {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                List {
                    bankingSection
                    payoutsSection
                }
                .listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Payouts")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { showRequest = true } label: {
                    Image(systemName: "indianrupeesign.circle.fill")
                }
                .disabled(banking == nil)
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showRequest) {
            NavigationStack {
                RequestPayoutSheet { amount in
                    Task { await request(amount: amount) }
                    showRequest = false
                }
            }
        }
    }

    @ViewBuilder
    private var bankingSection: some View {
        Section("Banking") {
            if let banking {
                Button {
                    path.append(MoreRoute.banking)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(banking.bankName).font(.system(size: 14, weight: .semibold))
                            Text("•••• \(banking.accountLast4 ?? "")")
                                .font(.system(size: 13))
                                .foregroundStyle(.secondary)
                            Text(banking.holderName).font(.system(size: 12)).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(.tertiary).font(.footnote)
                    }
                }
                .buttonStyle(.plain)
            } else {
                Button {
                    path.append(MoreRoute.banking)
                } label: {
                    Label("Add banking details to enable payouts",
                          systemImage: "creditcard.fill")
                }
            }
        }
    }

    @ViewBuilder
    private var payoutsSection: some View {
        Section("History") {
            if payouts.isEmpty {
                Text("No payouts yet.")
                    .font(.system(size: 13))
                    .foregroundStyle(.secondary)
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
                Text("₹\(payout.amount)").font(.system(size: 16, weight: .bold))
                Text("Requested \(RelativeTime.short(fromUnixMs: payout.requestedAt))")
                    .font(.system(size: 12)).foregroundStyle(.secondary)
                if let bank = payout.bankName, let last4 = payout.accountLast4 {
                    Text("\(bank) •••• \(last4)")
                        .font(.system(size: 12))
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
            statusBadge(payout.status)
        }
    }

    private func statusBadge(_ status: Payout.PayoutStatus) -> some View {
        let (label, color): (String, Color) = {
            switch status {
            case .processing: return ("Processing", .orange)
            case .completed:  return ("Completed", .green)
            case .rejected:   return ("Rejected", .red)
            }
        }()
        return Text(label)
            .font(.system(size: 11, weight: .bold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.15))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    // MARK: - Data

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        async let p: [Payout] = (try? service.list()) ?? []
        async let b: BankingDetails? = try? service.banking()
        let (payoutResults, bankingResults) = await (p, b)
        payouts = payoutResults
        banking = bankingResults
    }

    private func request(amount: Int) async {
        do {
            let payout = try await service.request(amount: amount)
            payouts.insert(payout, at: 0)
            ToastCenter.shared.show("Payout requested", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't request payout",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}

// MARK: - Request payout sheet

private struct RequestPayoutSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onSubmit: (Int) -> Void

    @State private var amount: Int = 1000

    var body: some View {
        Form {
            Section {
                Stepper("₹\(amount)", value: $amount, in: 100...10_000_000, step: 100)
            } header: {
                Text("Amount")
            } footer: {
                Text("Minimum ₹100. Funds typically arrive in 5–7 business days.")
            }
        }
        .navigationTitle("Request payout")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    onSubmit(amount)
                } label: {
                    Text("Request").bold()
                }
            }
        }
    }
}
