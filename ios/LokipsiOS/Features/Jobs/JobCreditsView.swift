import SwiftUI

/// Buy hot-job + hot-apply credits. Backend's `/me/job-credits` returns
/// current balances + (paisa-priced) rates; this screen lets the user buy
/// in quantities of 1–10.
struct JobCreditsView: View {
    @State private var credits: JobCredits?
    @State private var isLoading = false
    @State private var purchasingKind: JobCreditKind?
    @State private var quantity: Int = 1

    private let service = JobService()

    var body: some View {
        Group {
            if let credits {
                content(credits)
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyStateView(
                    systemImage: "flame",
                    title: "Couldn't load credits",
                    message: nil
                )
            }
        }
        .navigationTitle("Hot credits")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    @ViewBuilder
    private func content(_ credits: JobCredits) -> some View {
        Form {
            Section {
                LabeledContent("Hot job credits", value: "\(credits.hotJobs)")
                LabeledContent("Hot apply credits", value: "\(credits.hotApps)")
            } footer: {
                Text("Hot job credits promote a job posting to the top of /work for 7 days. Hot apply credits surface your application above other candidates.")
            }

            if BuildConfig.purchasesEnabled {
                Section {
                    Stepper("Quantity: \(quantity)", value: $quantity, in: 1...10)

                    purchaseRow(
                        title: "Hot job × \(quantity)",
                        price: credits.prices.hotJob,
                        kind: .hotJob
                    )
                    purchaseRow(
                        title: "Hot apply × \(quantity)",
                        price: credits.prices.hotApp,
                        kind: .hotApp
                    )
                } header: {
                    Text("Buy more")
                }
            } else {
                // App Store 3.1.1 (Option B): credits are bought on the web.
                Section {
                    Text("Credits are purchased on the web. Your balance above stays available here.")
                        .font(.footnote).foregroundStyle(.lokipsMuted)
                }
            }
        }
    }

    private func purchaseRow(title: String, price: Int, kind: JobCreditKind) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(LokipsFont.sans(15))
                Text("₹\(price * quantity)").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
            Spacer()
            Button {
                Task { await buy(kind) }
            } label: {
                if purchasingKind == kind {
                    ProgressView()
                } else {
                    Text("Buy").font(LokipsFont.sans(14, .semibold))
                }
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.small)
            .disabled(purchasingKind != nil)
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        credits = try? await service.credits()
    }

    private func buy(_ kind: JobCreditKind) async {
        purchasingKind = kind
        defer { purchasingKind = nil }
        do {
            let order = try await service.buyCredits(kind: kind, quantity: quantity)
            let outcome = await PaymentsService().settle(order)
            guard outcome == .paid else {
                ToastCenter.shared.show("Payment not completed",
                                      systemImage: "exclamationmark.triangle.fill", tint: .red)
                return
            }
            await load()
            Haptics.success()
            ToastCenter.shared.show("Credits added", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't buy credits",
                                  systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
