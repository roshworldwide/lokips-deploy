import SwiftUI

private let blue500 = Color(hex: 0x3B82F6)
private let blue600 = Color(hex: 0x2563EB)
private let gold = Color(hex: 0xF5A623)
private let red = Color(hex: 0xE53935)
private let darkInk = Color(hex: 0x0F1419)
private let green600 = Color(hex: 0x16A34A)
private let createCompanyBlue = Color(hex: 0x1D9BF0)
private let disabledBg = Color(hex: 0xE0E0E0)
private let disabledFg = Color(hex: 0x9E9E9E)

struct PremiumView: View {
    @Binding var path: NavigationPath

    @Environment(\.authStore) private var authStore
    @Environment(\.subscriptionStore) private var subscriptionStore
    @Environment(\.openURL) private var openURL

    @State private var status: PremiumStatus?
    @State private var isLoading = false
    @State private var processingTier: SubscriptionTier?
    @State private var successTier: SubscriptionTier?

    @State private var yearly = false
    @State private var subscriptionTypeOverride: String?
    @State private var showCreateCompany = false

    private let service = PremiumService()

    private var isCompany: Bool { authStore.user?.type == .company }
    private var subscriptionType: String { subscriptionTypeOverride ?? (isCompany ? "group" : "individual") }
    private var currentTier: SubscriptionTier { status?.tier ?? .free }
    private var daysRemaining: Int { Self.daysRemaining(startedAt: status?.startedAt) }
    private var isWithinPeriod: Bool { daysRemaining > 0 }
    private var accountKind: String { subscriptionType == "group" ? "company" : "individual" }
    private var previewingCompany: Bool { !isCompany && subscriptionType == "group" }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header

                if !isCompany {
                    iconSegmentedToggle
                }

                billingToggle

                if subscriptionType == "individual" && subscriptionStore.productsUnavailable {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: "clock.badge.exclamationmark")
                            .font(.system(size: 16)).foregroundStyle(gold)
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Subscriptions are being set up")
                                .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                            Text("Plans aren't available for purchase just yet. Please check back soon — if you've already subscribed, tap Restore Purchases.")
                                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(gold.opacity(0.10))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                VStack(spacing: 14) {
                    ForEach(specs, id: \.tier) { spec in
                        tierCard(spec)
                    }
                }
                .blur(radius: previewingCompany ? 6 : 0)
                .overlay {
                    if previewingCompany {
                        ZStack {
                            Color.white.opacity(0.3)
                                .clipShape(RoundedRectangle(cornerRadius: 16))
                            Button { showCreateCompany = true } label: {
                                Text("Create Company Account")
                                    .font(LokipsFont.sans(16, .bold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 32)
                                    .padding(.vertical, 14)
                                    .background(createCompanyBlue)
                                    .clipShape(Capsule())
                            }
                        }
                    }
                }

                Text("Cancel anytime.")
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)

                VStack(spacing: 10) {
                    Button {
                        Task { await restore() }
                    } label: {
                        Group {
                            if subscriptionStore.isRestoring {
                                ProgressView()
                            } else {
                                Text("Restore Purchases")
                                    .font(LokipsFont.sans(14, .semibold))
                            }
                        }
                        .foregroundStyle(Color.lokipsBlue)
                    }
                    .buttonStyle(.plain)
                    .disabled(subscriptionStore.isRestoring)

                    if currentTier != .free && isWithinPeriod {
                        Button {
                            openURL(URL(string: "https://apps.apple.com/account/subscriptions")!)
                        } label: {
                            Text("Manage Subscription")
                                .font(LokipsFont.sans(14, .semibold))
                                .foregroundStyle(Color.lokipsBlue)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .frame(maxWidth: .infinity)

                if subscriptionType == "group" && !BuildConfig.purchasesEnabled {
                    Text("Company subscriptions are managed on the web. Plans you already have stay active here.")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                }

                comparisonTable

                subscriptionLegalFooter
            }
            .padding(20)
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Lokips Subscription")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await Analytics.shared.track(.paywallViewed, [
                "source": .string("executive_room"),
                "suggested_plan": .string(subscriptionType == "group" ? "company" : "portfolio"),
            ])
            await subscriptionStore.loadProducts()
            await subscriptionStore.reportCancellationsIfAny()
            await load()
        }
        .refreshable {
            await subscriptionStore.loadProducts()
            await load()
        }
        .sheet(isPresented: $showCreateCompany) {
            NavigationStack {
                CreateCompanyView { created in
                    showCreateCompany = false
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 350_000_000)
                        path.append(MoreRoute.company(created.id))
                    }
                }
            }
        }
        .overlay {
            if let t = successTier { successDialog(t) }
        }
    }

    private func successDialog(_ tier: SubscriptionTier) -> some View {
        ZStack {
            Color.black.opacity(0.4).ignoresSafeArea()
            VStack(spacing: 12) {
                SubscriptionBadge(tier: tier, size: 48)
                Text("\(tierLabel(tier)) Activated!")
                    .font(LokipsFont.sans(20, .bold))
                    .foregroundStyle(.lokipsInk)
                    .multilineTextAlignment(.center)
                Text("Your \(tierLabel(tier)) subscription is now active. Your "
                     + (tier == .portfolio ? "cobalt seal" : "crimson seal")
                     + " is now visible across the platform.")
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(.lokipsMuted)
                    .multilineTextAlignment(.center)
                Button { dismissSuccess() } label: {
                    Text("Continue")
                        .font(LokipsFont.sans(15, .bold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(tier == .portfolio ? gold : red)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 4)
            }
            .padding(24)
            .frame(maxWidth: 320)
            .background(Color.lokipsBackground)
            .clipShape(RoundedRectangle(cornerRadius: 20))
            .padding(.horizontal, 32)
        }
    }

    private func dismissSuccess() {
        successTier = nil
        Task { await authStore.refreshMe(silently: true) }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                ZStack {
                    Circle().fill(gold).frame(width: 40, height: 40)
                    Image(systemName: "crown.fill")
                        .font(.system(size: 18))
                        .foregroundStyle(.white)
                }
                Text("Lokips Subscription")
                    .font(LokipsFont.sans(24, .bold))
                    .foregroundStyle(.lokipsInk)
            }
            Text("Unlock the full potential of Lokips")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)

            if currentTier != .free && isWithinPeriod {
                let accent = currentTier == .bureaucrat ? red : gold
                let bannerBg = currentTier == .bureaucrat ? Color(hex: 0xFFF0F0) : Color(hex: 0xFFF8E7)
                let bannerBorder = currentTier == .bureaucrat ? Color(hex: 0xFFCDD2) : Color(hex: 0xFFE082)
                HStack(spacing: 8) {
                    SubscriptionBadge(tier: currentTier, size: 18)
                    Text("\(tierLabel(currentTier)) — Active")
                        .font(LokipsFont.sans(13, .semibold))
                        .foregroundStyle(accent)
                    Text("· \(daysRemaining) \(daysRemaining != 1 ? "days" : "day") remaining")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(bannerBg)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(bannerBorder, lineWidth: 1))
            }
        }
    }

    private var iconSegmentedToggle: some View {
        HStack(spacing: 2) {
            toggleOption("Individual", icon: "person.fill", on: subscriptionType == "individual") {
                subscriptionTypeOverride = "individual"
            }
            toggleOption("Company", icon: "building.2.fill", on: subscriptionType == "group") {
                subscriptionTypeOverride = "group"
            }
        }
        .padding(2)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 9))
    }

    private func toggleOption(_ label: String, icon: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon)
                    .font(.system(size: 13))
                    .foregroundStyle(.lokipsInk)
                Text(label)
                    .font(LokipsFont.sans(13, on ? .semibold : .regular))
                    .foregroundStyle(.lokipsInk)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 9)
            .background(on ? Color.lokipsSurface : .clear)
            .clipShape(RoundedRectangle(cornerRadius: 7))
        }
        .buttonStyle(.plain)
    }

    private var billingToggle: some View {
        HStack(spacing: 2) {
            Button { yearly = false } label: {
                Text("Monthly")
                    .font(LokipsFont.sans(13, !yearly ? .semibold : .regular))
                    .foregroundStyle(.lokipsInk)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 9)
                    .background(!yearly ? Color.lokipsSurface : .clear)
                    .clipShape(RoundedRectangle(cornerRadius: 7))
            }
            .buttonStyle(.plain)
            Button { yearly = true } label: {
                HStack(spacing: 6) {
                    Text("Yearly")
                        .font(LokipsFont.sans(13, yearly ? .semibold : .regular))
                        .foregroundStyle(.lokipsInk)
                    if subscriptionType == "individual", Self.maxSavings(subscriptionType) > 0 {
                        Text("Save up to ₹\(Self.maxSavings(subscriptionType))")
                            .font(LokipsFont.sans(11, .semibold))
                            .foregroundStyle(green600)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 9)
                .background(yearly ? Color.lokipsSurface : .clear)
                .clipShape(RoundedRectangle(cornerRadius: 7))
            }
            .buttonStyle(.plain)
        }
        .padding(2)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 9))
    }

    private struct TierSpec {
        let tier: SubscriptionTier
        let label: String
        let features: [String]
    }

    private var specs: [TierSpec] {
        accountKind == "company" ? Self.companyTiers : Self.individualTiers
    }

    @ViewBuilder
    private func tierCard(_ spec: TierSpec) -> some View {
        let isCurrent = currentTier == spec.tier
        let accent: Color = {
            switch spec.tier {
            case .portfolio: return blue500
            case .bureaucrat: return red
            default: return .lokipsBorder
            }
        }()
        let outlined = spec.tier == .portfolio || (spec.tier == .bureaucrat && isCurrent)

        VStack(alignment: .leading, spacing: 14) {
            if spec.tier == .portfolio && isCurrent && isWithinPeriod {
                tierBadge("ACTIVE", gold, crown: true)
            } else if spec.tier == .portfolio {
                tierBadge("POPULAR", blue500, crown: false)
            } else if spec.tier == .bureaucrat && isCurrent && isWithinPeriod {
                tierBadge("ACTIVE", red, crown: true)
            }

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    SubscriptionBadge(tier: spec.tier, size: 18)
                    Text(spec.label)
                        .font(LokipsFont.sans(22, .bold))
                        .foregroundStyle(.lokipsInk)
                }
                if spec.tier == .free {
                    Text("₹0").font(LokipsFont.sans(34, .bold)).foregroundStyle(.lokipsInk)
                    Text("per month").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                } else {
                    Text(priceText(spec.tier))
                        .font(LokipsFont.sans(34, .bold))
                        .foregroundStyle(.lokipsInk)
                    Text(subscriptionType == "group" ? "per user/month" : "per month")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                    if yearly {
                        let savings = Self.savings(spec.tier, subscriptionType)
                        HStack(spacing: 4) {
                            Text(billedAnnuallyText(spec.tier))
                                .font(LokipsFont.sans(11))
                                .foregroundStyle(.lokipsMuted)
                            if savings > 0 {
                                Text("• Save ₹\(savings)")
                                    .font(LokipsFont.sans(11, .semibold))
                                    .foregroundStyle(green600)
                            }
                        }
                    }
                }
            }

            if spec.tier == .free {
                disabledButton(currentTier == .free ? "Current Plan" : "Free Plan")
            } else {
                let base = spec.tier == .portfolio
                    ? Self.portfolioButtonState(currentTier, within: isWithinPeriod, days: daysRemaining)
                    : Self.bureaucratButtonState(currentTier, within: isWithinPeriod, days: daysRemaining)
                let state = Self.applyAvailability(
                    base,
                    unpurchasable: subscriptionType == "individual" && subscriptionStore.productsUnavailable
                )
                let actionable = state.isSubscribe && !state.disabled
                tierButton(
                    state: state,
                    enabled: actionable && processingTier == nil,
                    loading: processingTier == spec.tier
                ) {
                    triggerSubscribe(spec.tier)
                }
                if let note = state.note {
                    Text(note)
                        .font(LokipsFont.sans(11))
                        .foregroundStyle(.lokipsMuted)
                        .frame(maxWidth: .infinity)
                        .multilineTextAlignment(.center)
                }
            }

            ForEach(spec.features, id: \.self) { f in
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "checkmark")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(accent)
                        .padding(.top, 2)
                    Text(f)
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsInk)
                }
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(outlined ? accent : .lokipsBorder, lineWidth: outlined ? 2 : 1)
        )
    }

    private func tierBadge(_ text: String, _ color: Color, crown: Bool) -> some View {
        HStack(spacing: 4) {
            if crown {
                Image(systemName: "crown.fill")
                    .font(.system(size: 11))
                    .foregroundStyle(.white)
            }
            Text(text)
                .font(LokipsFont.sans(12, .semibold))
                .foregroundStyle(.white)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 5)
        .background(color)
        .clipShape(Capsule())
    }

    private struct BtnState {
        let label: String
        let disabled: Bool
        let note: String?
        let isSubscribe: Bool
        let bg: Color
        let fg: Color
    }

    private static func daysText(_ n: Int) -> String { "\(n) \(n != 1 ? "days" : "day")" }

    private static func applyAvailability(_ state: BtnState, unpurchasable: Bool) -> BtnState {
        guard unpurchasable, state.isSubscribe else { return state }
        return BtnState(
            label: state.label,
            disabled: true,
            note: "Not available on the App Store yet",
            isSubscribe: false,
            bg: disabledBg,
            fg: disabledFg
        )
    }

    private static func portfolioButtonState(_ currentTier: SubscriptionTier, within: Bool, days: Int) -> BtnState {
        switch currentTier {
        case .portfolio:
            return within
                ? BtnState(label: "Current Plan", disabled: true, note: "Renews in \(daysText(days))", isSubscribe: false, bg: gold, fg: .white)
                : BtnState(label: "Renew Portfolio", disabled: false, note: "Your previous period has ended", isSubscribe: true, bg: gold, fg: .white)
        case .bureaucrat:
            return within
                ? BtnState(label: "Downgrade Unavailable", disabled: true, note: "Cannot downgrade for \(daysText(days))", isSubscribe: false, bg: disabledBg, fg: disabledFg)
                : BtnState(label: "Switch to Portfolio", disabled: false, note: "Your previous period has ended", isSubscribe: true, bg: gold, fg: .white)
        default:
            return BtnState(label: "Upgrade to Portfolio", disabled: false, note: nil, isSubscribe: true, bg: blue600, fg: .white)
        }
    }

    private static func bureaucratButtonState(_ currentTier: SubscriptionTier, within: Bool, days: Int) -> BtnState {
        switch currentTier {
        case .bureaucrat:
            return within
                ? BtnState(label: "Current Plan", disabled: true, note: "Renews in \(daysText(days))", isSubscribe: false, bg: red, fg: .white)
                : BtnState(label: "Renew Bureaucrat", disabled: false, note: "Your previous period has ended", isSubscribe: true, bg: red, fg: .white)
        case .portfolio:
            return BtnState(label: "Upgrade to Bureaucrat", disabled: false, note: nil, isSubscribe: true, bg: red, fg: .white)
        default:
            return BtnState(label: "Upgrade to Bureaucrat", disabled: false, note: nil, isSubscribe: true, bg: darkInk, fg: .white)
        }
    }

    private func tierButton(state: BtnState, enabled: Bool, loading: Bool, onClick: @escaping () -> Void) -> some View {
        let bg = state.disabled ? state.bg : (enabled ? state.bg : state.bg.opacity(0.55))
        return Button(action: onClick) {
            Group {
                if loading {
                    ProgressView().tint(.white)
                } else {
                    Text(state.label)
                        .font(LokipsFont.sans(15, .semibold))
                        .foregroundStyle(state.fg)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 13)
            .background(bg)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    private func disabledButton(_ text: String) -> some View {
        Text(text)
            .font(LokipsFont.sans(15, .semibold))
            .foregroundStyle(.lokipsMuted)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 13)
            .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private var subscriptionLegalFooter: some View {
        VStack(spacing: 10) {
            Text("Payment is charged to your Apple Account at confirmation of purchase. "
                 + "The subscription renews automatically for the same price and period "
                 + "unless it is cancelled at least 24 hours before the end of the current "
                 + "period. Your account is charged for renewal within 24 hours before the "
                 + "period ends. You can manage or cancel your subscription in your App "
                 + "Store account settings.")
                .font(LokipsFont.sans(11))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 18) {
                Button("Terms of Service") { openURL(URL(string: LegalLinks.terms)!) }
                    .buttonStyle(.plain)
                Button("Privacy Policy") { openURL(URL(string: LegalLinks.privacy)!) }
                    .buttonStyle(.plain)
            }
            .font(LokipsFont.sans(12, .semibold))
            .foregroundStyle(Color.lokipsBlue)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 4)
    }

    private struct CompareRow {
        let feature, free, portfolio, bureaucrat: String
    }

    private static let compareIndividual: [CompareRow] = [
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
        .init(feature: "Dashboard analytics", free: "—", portfolio: "✓", bureaucrat: "✓"),
        .init(feature: "Crown icon", free: "—", portfolio: "Portfolio", bureaucrat: "Bureaucrat"),
        .init(feature: "Support", free: "Standard", portfolio: "Quick", bureaucrat: "Quick + Call back"),
    ]

    private static let compareCompany: [CompareRow] = [
        .init(feature: "Visibility", free: "Standard", portfolio: "Increased", bureaucrat: "Highest"),
        .init(feature: "RPM", free: "Standard", portfolio: "+15%", bureaucrat: "+30%"),
        .init(feature: "Ad credits", free: "—", portfolio: "Up to ₹10,000", bureaucrat: "Up to ₹25,000"),
        .init(feature: "Club ownerships", free: "2", portfolio: "20", bureaucrat: "Unlimited"),
        .init(feature: "Ads on feed & videos", free: "Shown", portfolio: "Hidden", bureaucrat: "Ad-free"),
        .init(feature: "Ask AI", free: "—", portfolio: "✓", bureaucrat: "✓"),
        .init(feature: "Startup consultation", free: "—", portfolio: "—", bureaucrat: "Free"),
        .init(feature: "Analytics", free: "Basic", portfolio: "Advanced", bureaucrat: "Advanced"),
        .init(feature: "Crown icon", free: "—", portfolio: "Portfolio", bureaucrat: "Bureaucrat"),
        .init(feature: "Support", free: "Standard", portfolio: "Quick + Call back", bureaucrat: "Quick + Call back"),
    ]

    private var comparisonTable: some View {
        let company = accountKind == "company"
        let rows = company ? Self.compareCompany : Self.compareIndividual
        return VStack(alignment: .leading, spacing: 10) {
            Text("Compare \(company ? "Company" : "Individual") Plans")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
                .padding(.top, 12)

            HStack(spacing: 4) {
                Spacer()
                Text("Basic")
                    .font(LokipsFont.sans(11, .bold))
                    .foregroundStyle(.lokipsMuted)
                    .frame(width: 62)
                    .multilineTextAlignment(.center)
                Text("Portfolio")
                    .font(LokipsFont.sans(11, .bold))
                    .foregroundStyle(blue600)
                    .frame(width: 62)
                    .multilineTextAlignment(.center)
                Text("Bureaucrat")
                    .font(LokipsFont.sans(11, .bold))
                    .foregroundStyle(red)
                    .frame(width: 62)
                    .multilineTextAlignment(.center)
            }
            .padding(.vertical, 6)
            Divider().overlay(Color.lokipsBorder)
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(spacing: 4) {
                    Text(row.feature)
                        .font(LokipsFont.sans(11, .medium))
                        .foregroundStyle(.lokipsInk)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    compareCell(row.free, currentTier == .free ? .lokipsBlue : .lokipsMuted, active: currentTier == .free)
                    compareCell(row.portfolio, blue600, active: currentTier == .portfolio)
                    compareCell(row.bureaucrat, red, active: currentTier == .bureaucrat)
                }
                .padding(.vertical, 6)
                Divider().overlay(Color.lokipsBorder.opacity(0.5))
            }
        }
    }

    private func compareCell(_ value: String, _ color: Color, active: Bool) -> some View {
        Text(value)
            .font(LokipsFont.sans(11, active ? .bold : .regular))
            .foregroundStyle(color)
            .frame(width: 62)
            .multilineTextAlignment(.center)
    }

    private struct Pricing {
        let monthly: Int
        let yearly: Int
        let savings: Int
    }

    private static let portfolioPricing: [String: Pricing] = [
        "individual": Pricing(monthly: 499, yearly: 5499, savings: 489),
        "group": Pricing(monthly: 7000, yearly: 84000, savings: 0),
    ]
    private static let bureaucratPricing: [String: Pricing] = [
        "individual": Pricing(monthly: 999, yearly: 10999, savings: 989),
        "group": Pricing(monthly: 12000, yearly: 144000, savings: 0),
    ]

    private static func pricingFor(_ tier: SubscriptionTier, _ type: String) -> Pricing {
        let table = tier == .portfolio ? portfolioPricing : bureaucratPricing
        return table[type] ?? table["individual"]!
    }

    private static func maxSavings(_ type: String) -> Int {
        max(savings(.portfolio, type), savings(.bureaucrat, type))
    }

    private static func price(_ tier: SubscriptionTier, _ type: String, yearly: Bool) -> Int {
        let p = pricingFor(tier, type)
        return yearly ? Int((Double(p.yearly) / 12.0).rounded()) : p.monthly
    }

    private static func yearlyTotal(_ tier: SubscriptionTier, _ type: String) -> Int {
        pricingFor(tier, type).yearly
    }

    private static func savings(_ tier: SubscriptionTier, _ type: String) -> Int {
        type == "individual" ? pricingFor(tier, type).savings : 0
    }

    private func priceText(_ tier: SubscriptionTier) -> String {
        if subscriptionType == "individual",
           let product = subscriptionStore.product(for: tier, yearly: yearly) {
            if yearly {
                return (product.price / 12)
                    .formatted(product.priceFormatStyle.precision(.fractionLength(0)))
            }
            return product.displayPrice
        }
        return "₹\(Self.price(tier, subscriptionType, yearly: yearly))"
    }

    private func billedAnnuallyText(_ tier: SubscriptionTier) -> String {
        if subscriptionType == "individual",
           let product = subscriptionStore.product(for: tier, yearly: true) {
            return "Billed \(product.displayPrice) annually"
        }
        return "Billed ₹\(Self.yearlyTotal(tier, subscriptionType).formatted(.number.grouping(.automatic))) annually"
    }

    private static func daysRemaining(startedAt: Int64?) -> Int {
        guard let startedAt else { return 0 }
        let elapsed = Date().timeIntervalSince1970 * 1000 - Double(startedAt)
        let remaining = 30.0 * 24 * 60 * 60 * 1000 - elapsed
        return remaining > 0 ? Int((remaining / (24.0 * 60 * 60 * 1000)).rounded(.up)) : 0
    }

    private func tierLabel(_ tier: SubscriptionTier) -> String {
        tier.rawValue.capitalized
    }

    private static let individualTiers: [TierSpec] = [
        TierSpec(tier: .free, label: "Basic", features: [
            "3 Web Network project uploads",
            "6 Private project uploads",
            "200 MB per project limit",
            "Can accept up to 10 collaboration requests",
        ]),
        TierSpec(tier: .portfolio, label: "Portfolio", features: [
            "6 Web Network project uploads",
            "15 Private project uploads",
            "4 GB per project limit",
            "Can accept up to 20 collaboration requests",
            "1 Free Developer Consultation call",
            "30% higher RPM (Get paid more per million impressions)",
            "Increased visibility in search & social feed",
            "No ads on social page",
            "Access to Advertisement",
            "2 Club Ownerships",
            "Portfolio Crown icon at profile",
            "Access to dashboard analytics",
            "Quick support",
        ]),
        TierSpec(tier: .bureaucrat, label: "Bureaucrat", features: [
            "10 Web Network project uploads",
            "Unlimited Private project uploads",
            "5 GB per project limit",
            "Unlimited collaboration requests",
            "3 Free Developer Consultation calls",
            "50% higher RPM (Get paid more per million impressions)",
            "Highest visibility on Lokips",
            "No ads on social page",
            "Access to Advertisement",
            "Unlimited Club Ownership",
            "₹1,000 Ad Credits",
            "Bureaucrat Crown icon at profile",
            "Access to dashboard analytics",
            "Quick support & Call back requests",
        ]),
    ]

    private static let companyTiers: [TierSpec] = [
        TierSpec(tier: .free, label: "Basic", features: [
            "Standard visibility",
            "Standard RPM",
            "2 Club Ownerships",
            "Standard Support",
            "Basic Analytics",
        ]),
        TierSpec(tier: .portfolio, label: "Portfolio", features: [
            "Increased visibility",
            "15% higher RPM (Earn more per million impressions)",
            "Up to ₹10,000 Ad Credits",
            "20 Club Ownerships",
            "No ads on social feed and videos",
            "Access to Ask AI",
            "Quick Support & Call back requests",
            "Advanced Dashboard Analytics",
            "Portfolio Crown icon at profile",
        ]),
        TierSpec(tier: .bureaucrat, label: "Bureaucrat", features: [
            "Highest visibility",
            "30% higher RPM (Earn more per million impressions)",
            "Up to ₹25,000 Ad Credits",
            "Unlimited Club Ownerships",
            "Ad-free experience",
            "Access to Ask AI",
            "Quick Support & Call back requests",
            "Free Startup Consultation",
            "Advanced Dashboard Analytics",
            "Bureaucrat Crown icon at profile",
        ]),
    ]

    private func triggerSubscribe(_ tier: SubscriptionTier) {
        if subscriptionType == "individual" {
            Task { await purchaseWithApple(tier) }
        } else if BuildConfig.purchasesEnabled {
            Task { await subscribe(to: tier) }
        } else {
            successTier = tier
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        status = try? await service.status()
    }

    private func purchaseWithApple(_ tier: SubscriptionTier) async {
        processingTier = tier
        defer { processingTier = nil }
        switch await subscriptionStore.purchase(tier: tier, yearly: yearly) {
        case .success:
            let product = subscriptionStore.product(for: tier, yearly: yearly)
            await Analytics.shared.track(.subscriptionStarted, [
                "plan": .string(tier.rawValue),
                "amount": .double(NSDecimalNumber(decimal: product?.price ?? 0).doubleValue),
                "period": .string(yearly ? "yearly" : "monthly"),
            ])
            await load()
            await authStore.refreshMe(silently: true)
            Haptics.lightTap()
            successTier = tier
        case .cancelled:
            break
        case .pending:
            ToastCenter.shared.show("Purchase is pending approval.",
                                    systemImage: "clock.fill")
        case .failed(let message):
            ToastCenter.shared.show(message,
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func restore() async {
        switch await subscriptionStore.restorePurchases() {
        case .restored(let tier):
            await load()
            await authStore.refreshMe(silently: true)
            ToastCenter.shared.show("\(tierLabel(tier)) subscription restored.",
                                    systemImage: "checkmark.circle.fill")
        case .nothingToRestore:
            ToastCenter.shared.show("Nothing to restore.")
        case .failed(let message):
            ToastCenter.shared.show(message,
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func subscribe(to tier: SubscriptionTier) async {
        processingTier = tier
        defer { processingTier = nil }
        do {
            let order = try await service.subscribe(to: tier,
                                                    plan: subscriptionType,
                                                    period: yearly ? "yearly" : "monthly")
            let outcome = await PaymentsService().settle(order)
            guard outcome == .paid else {
                ToastCenter.shared.show("Payment not completed",
                                        systemImage: "exclamationmark.triangle.fill", tint: .red)
                return
            }
            await load()
            await authStore.refreshMe(silently: true)
            Haptics.lightTap()
            successTier = tier
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Payment not completed",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {}
    }
}
