import SwiftUI

/// Buy hot-job + hot-apply credits ("✦ Luxury"). Backend's `/me/job-credits`
/// returns current balances + prices; users buy in quantities of 1–10.
///
/// Companies post jobs → they see Hot Job credits; individuals apply → they
/// see Hot Application credits. Each account type only sees the credit type
/// relevant to it.
struct JobCreditsView: View {
    @Environment(\.authStore) private var authStore

    @State private var credits: JobCredits?
    @State private var isLoading = false
    @State private var purchasingKind: JobCreditKind?
    @State private var quantity: Int = 1

    private let service = JobService()

    private var isCompany: Bool { authStore.user?.type == .company }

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
        .navigationTitle("✦ Luxury")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    @ViewBuilder
    private func content(_ credits: JobCredits) -> some View {
        Form {
            // Balances — companies see Hot Job, individuals see Hot Application.
            Section {
                if isCompany {
                    LabeledContent("🔥 Hot Job Credits", value: "\(credits.hotJobs)")
                } else {
                    LabeledContent("⚡ Hot Application Credits", value: "\(credits.hotApps)")
                }
            } header: {
                Text("Premium job boosting credits")
            }

            // Hot Job — benefits (web LuxuryPage). Companies only (they post jobs).
            if isCompany {
                Section("🔥 Hot Job · ₹\(credits.prices.hotJob) / credit") {
                    benefit("Pinned at the top of the Work feed")
                    benefit("Appears first in all search results")
                    benefit("Distinctive 🔥 HOT badge on your listing")
                    benefit("Increased visibility across the platform")
                }
            }

            // Hot Application — benefits (web LuxuryPage). Individuals only (they apply).
            if !isCompany {
                Section("⚡ Hot Application · ₹\(credits.prices.hotApp) / credit") {
                    benefit("Appears at the top of the applicant list")
                    benefit("Guaranteed 48-hour response from employer")
                    benefit("Distinctive ⚡ HOT badge on your application")
                    benefit("Priority review by hiring team")
                }
            }

            // Buy more — gated behind purchasesEnabled (App Store 3.1.1: job
            // credits are a digital good, bought on the web for v1; the
            // balances above still display + work).
            if BuildConfig.purchasesEnabled {
                Section("Buy more") {
                    Stepper("Quantity: \(quantity)", value: $quantity, in: 1...10)

                    // Companies buy Hot Job; individuals buy Hot Application.
                    if isCompany {
                        purchaseRow(
                            title: "Hot job × \(quantity)",
                            price: credits.prices.hotJob,
                            kind: .hotJob
                        )
                    } else {
                        purchaseRow(
                            title: "Hot apply × \(quantity)",
                            price: credits.prices.hotApp,
                            kind: .hotApp
                        )
                    }
                }
            } else {
                // App Store 3.1.1 (Option B): credits are bought on the web.
                Section("Buy more") {
                    Text("Credits are purchased on lokips.com — your balance here stays in sync.")
                        .font(.footnote).foregroundStyle(.lokipsMuted)
                }
            }

            // How it works (web LuxuryPage info block).
            Section("ℹ️ How it works") {
                info("Credits are stored in your account and used when posting a Hot Job or submitting a Hot Application.")
                info("Hot Jobs are automatically pinned at the top of the feed and search results.")
                info("Hot Applications are shown first in the applicant list with a guaranteed 48-hour response commitment.")
                info("Each credit is consumed upon use. Unused credits do not expire.")
            }
        }
    }

    private func benefit(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Text("✓").font(LokipsFont.sans(14, .bold)).foregroundStyle(.lokipsSuccess)
            Text(text).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
        }
    }

    private func info(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Text("•").font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            Text(text).font(.system(size: 13)).foregroundStyle(.lokipsMuted)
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
