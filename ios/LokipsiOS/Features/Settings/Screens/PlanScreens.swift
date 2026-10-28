import StoreKit
import SwiftUI

/// A6.14. The plan, where it was bought, and how to manage it there.
struct PlanScreen: View {
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore
    @State private var subscription: SettingsAPI.Subscription?
    @State private var loading = true

    var body: some View {
        SettingsScaffold(title: "Plan and billing") {
            if loading && subscription == nil {
                ProgressView().padding(40)
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    HStack(spacing: 12) {
                        if let tier = planTier, tier != .free {
                            SubscriptionBadge(tier: tier, size: 22)
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(planName)
                                .font(.system(size: 17, weight: .semibold))
                                .foregroundStyle(SettingsTheme.textPrimary)
                            Text(statusLine)
                                .font(.system(size: 14))
                                .foregroundStyle(SettingsTheme.textSecondary)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, SettingsTheme.sideInset)
                    .padding(.vertical, 14)
                    .accessibilityElement(children: .combine)
                }
                SettingsGroupView(header: nil, footer: manageFooter) {
                    if canManageHere {
                        Button { Task { await manage() } } label: {
                            SettingsStaticRow(title: "Manage subscription",
                                              titleColor: SettingsTheme.accentText)
                        }
                        .buttonStyle(SettingsPressStyle())
                        SettingsDivider(inset: SettingsTheme.sideInset)
                    }
                    NavigationLink(value: MoreRoute.premium) {
                        SettingsStaticRow(title: "Compare plans") {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(SettingsTheme.textSecondary)
                        }
                    }
                    .buttonStyle(SettingsPressStyle())
                }
                if let invoices = subscription?.invoices, !invoices.isEmpty {
                    SettingsGroupView(header: "Billing history", footer: nil) {
                        ForEach(Array(invoices.enumerated()), id: \.element.id) { index, invoice in
                            if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                            Button {
                                if let url = SettingsLinks.safe(invoice.url) { SettingsLinks.open(url) }
                            } label: {
                                SettingsStaticRow(title: SettingsFormat.day(invoice.date) ?? "Invoice") {
                                    SettingsValueText(text: invoice.amount ?? "")
                                }
                            }
                            .buttonStyle(SettingsPressStyle())
                        }
                    }
                }
            }
        }
        .task {
            loading = true
            defer { loading = false }
            subscription = try? await store.api.subscription()
        }
    }

    private var planTier: SubscriptionTier? {
        subscription.map { SubscriptionTier(raw: $0.plan) } ?? authStore.user?.subscriptionTier
    }

    private var planName: String {
        switch planTier ?? .free {
        case .free: return "Basic"
        case .portfolio: return "Portfolio"
        case .bureaucrat: return "Bureaucrat"
        }
    }

    private var statusLine: String {
        guard let subscription else { return "Basic (free)" }
        switch subscription.status {
        case "active":
            return SettingsFormat.day(subscription.renewsAt).map { "Renews on \($0)" } ?? "Active"
        case "ending":
            return SettingsFormat.day(subscription.endsAt).map { "Ends on \($0)" } ?? "Ending"
        default:
            return "Basic (free)"
        }
    }

    /// A6.14: it can only be managed here when it was bought here.
    private var canManageHere: Bool {
        switch subscription?.store {
        case "apple": return true
        case "web": return SettingsLinks.safe(subscription?.manageUrl) != nil
        default: return false
        }
    }

    private var manageFooter: String? {
        switch subscription?.store {
        case "google": return "You subscribed on Android. Manage it in Google Play."
        case "web" where SettingsLinks.safe(subscription?.manageUrl) == nil:
            return "You subscribed on lokips.com. Manage it there."
        case "apple", "web", .none: return nil
        default: return "You subscribed on your iPhone. Manage it there."
        }
    }

    private func manage() async {
        switch subscription?.store {
        case "apple":
            guard let scene = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }) else { return }
            try? await AppStore.showManageSubscriptions(in: scene)
        case "web":
            if let url = SettingsLinks.safe(subscription?.manageUrl) { SettingsLinks.open(url) }
        default:
            break
        }
    }
}

/// A6.14.
struct VerificationScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var verification: SettingsAPI.Verification?
    @State private var loading = true

    var body: some View {
        SettingsScaffold(title: "Verification") {
            if loading && verification == nil {
                ProgressView().padding(40)
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    HStack(spacing: 10) {
                        if verification?.state == "verified" { VerifiedBadge(size: 22) }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(title)
                                .font(.system(size: 17, weight: .semibold))
                                .foregroundStyle(SettingsTheme.textPrimary)
                            if let since = SettingsFormat.day(verification?.since),
                               verification?.state == "verified" {
                                Text("Since \(since)")
                                    .font(.system(size: 14))
                                    .foregroundStyle(SettingsTheme.textSecondary)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, SettingsTheme.sideInset)
                    .padding(.vertical, 14)
                    .accessibilityElement(children: .combine)
                }
                if verification?.state == "not_verified",
                   let apply = SettingsLinks.safe(verification?.applyUrl) {
                    SettingsPrimaryButton(title: "Apply") { SettingsLinks.open(apply) }
                }
            }
        }
        .task {
            loading = true
            defer { loading = false }
            verification = try? await store.api.verification()
        }
    }

    private var title: String {
        switch verification?.state {
        case "verified": return "Your account is verified."
        case "in_review": return "In review"
        default: return "Not verified"
        }
    }
}

/// A6.15. One request a day; the file is a ZIP kept for 7 days.
struct DataExportScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var gate = ReauthGate()
    @State private var export: SettingsAPI.DataExport?
    @State private var loading = true
    @State private var busy = false

    var body: some View {
        SettingsScaffold(title: "Download your data") {
            SettingsGroupView(header: "What's included", footer: nil) {
                SettingsStaticRow(title: "Your profile, posts and replies, and the drops you posted")
                SettingsDivider(inset: SettingsTheme.sideInset)
                SettingsStaticRow(title: "Messages you sent and received, and the photos, videos and files you uploaded")
                SettingsDivider(inset: SettingsTheme.sideInset)
                SettingsStaticRow(title: "Follows and followers, lists, settings, reports you filed, and login history")
            }
            SettingsIntro(text: "The file is a ZIP with your data as JSON, plus a page you can read in a browser.")

            if loading && export == nil {
                ProgressView().padding(40)
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    switch export?.status {
                    case "preparing":
                        SettingsStaticRow(
                            title: "Preparing",
                            subtitle: "We're preparing your file. We'll email \(maskedEmail) when it's ready, usually within 48 hours."
                        )
                    case "ready":
                        SettingsStaticRow(
                            title: SettingsFormat.day(export?.expiresAt).map { "Ready until \($0)" } ?? "Ready"
                        ) {
                            SettingsSmallButton(title: "Download", busy: busy) { Task { await download() } }
                        }
                    default:
                        Button { Task { await request() } } label: {
                            SettingsStaticRow(title: "Request a download",
                                              titleColor: SettingsTheme.accentText) {
                                if busy { ProgressView() }
                            }
                        }
                        .buttonStyle(SettingsPressStyle())
                    }
                }
            }
        }
        .task { await load() }
        .reauthSheet(gate)
    }

    private var maskedEmail: String {
        export?.emailMasked ?? "your email"
    }

    private func load() async {
        loading = true
        defer { loading = false }
        export = try? await store.api.latestExport()
    }

    private func request() async {
        busy = true
        defer { busy = false }
        await gate.run({
            try await store.api.requestExport()
            await load()
        }, onError: { error in
            if case SettingsError.locked = error {
                store.show(notice: "You can request one download a day.")
            } else {
                store.show(notice: "Couldn't save. Try again.")
            }
        })
    }

    /// The link needs no login, so it works outside the app — which is the
    /// point of a download. It is opened only when it is `https` (C11).
    private func download() async {
        busy = true
        defer { busy = false }
        await gate.run({
            let link = try await store.api.exportLink()
            guard let url = SettingsLinks.safe(link.url) else {
                store.show(notice: "Couldn't save. Try again.")
                return
            }
            SettingsLinks.openExternally(url)
        }, onError: { _ in store.show(notice: "Couldn't save. Try again.") })
    }
}
