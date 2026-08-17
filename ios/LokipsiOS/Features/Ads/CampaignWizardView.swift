import SwiftUI

private let wizardBlue = Color(hex: 0x1D9BF0)

// ─── Pricing config — mirrors web CPM_CONFIG (src/pages/AdsOffice.tsx:25-31). ───
private struct Cpm {
    let rate: Int
    let min: Int
    let max: Int
}

private func cpmFor(_ type: AdCampaignType) -> Cpm {
    switch type {
    case .socialFeed: return Cpm(rate: 55, min: 800, max: 1400)
    case .webNetwork: return Cpm(rate: 95, min: 800, max: 1400)
    case .videos: return Cpm(rate: 170, min: 800, max: 1000)
    case .clubs: return Cpm(rate: 40, min: 800, max: 1400)
    case .financeOffice: return Cpm(rate: 200, min: 800, max: 1000)
    case .profile: return Cpm(rate: 55, min: 800, max: 1400) // boost — CPM unused
    }
}

/// Group-separated rupees, e.g. 12,500.
private func grouped(_ n: Int) -> String {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    return f.string(from: NSNumber(value: n)) ?? "\(n)"
}

// Boost pricing (Spring Boost per-minute / Profile per-hour).
private func boostRate(_ type: AdCampaignType) -> Int { type == .profile ? 40 : 8 }
private func boostMin(_ type: AdCampaignType) -> Int { type == .profile ? 4 : 30 }
private func boostUnit(_ type: AdCampaignType) -> String { type == .profile ? "hours" : "minutes" }
private func boostCost(_ type: AdCampaignType, _ duration: Int) -> Int {
    Int((Double(max(duration, boostMin(type))) * Double(boostRate(type))).rounded(.up))
}

/// Ad-campaign creation wizard — parity port of the web Ads Office flow
/// (mirrors the Android `CampaignWizardScreen`). Dynamic step count: Web
/// Network skips the Goal step (4 steps), everything else has 5 (Placement /
/// Content / Budget / Goal / Review). Spring Boost & Profile use a
/// per-minute/per-hour boost pricing model.
///
/// Digital-goods gating (App Store 3.1.1): funding a campaign triggers a
/// payment order, so when `BuildConfig.purchasesEnabled` is false the review
/// step shows a read-only "Fund campaigns on the web" note instead of an
/// active Pay button.
struct CampaignWizardView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    var onCreated: (AdCampaign) -> Void

    struct ContentItem: Identifiable {
        let id: String
        let name: String
        let desc: String
        var thumb: String?
    }

    struct ContentState {
        var loading = false
        var loaded = false
        var items: [ContentItem] = []
    }

    @State private var step = 0
    @State private var type: AdCampaignType?
    @State private var subType: String?
    @State private var selectedContentId: String?
    @State private var amount = 200
    @State private var duration = 1
    @State private var durationUnit = "days"
    @State private var goal: AdGoal?
    @State private var websiteUrl = ""
    @State private var billingName = ""
    @State private var billingEmail = ""
    @State private var billingGst = ""
    @State private var error: String?
    @State private var showSuccess = false
    @State private var successMessage = "Ad Placed!"
    @State private var createdCampaign: AdCampaign?
    @State private var content = ContentState()
    @State private var isSubmitting = false
    @State private var expandedSubType: String?

    private let adService = AdService()
    private let postService = PostService()
    private let toolService = ToolService()
    private let clubService = ClubService()

    private var isWebNetwork: Bool { type == .webNetwork }
    private var isBoost: Bool {
        (isWebNetwork && subType == "spring_boost") || type == .profile
    }
    private var totalSteps: Int { isWebNetwork ? 4 : 5 }
    private var displayStep: Int { (isWebNetwork && step >= 4) ? step - 1 : step }
    private var stepLabel: String {
        switch step {
        case 1: return "Placement"
        case 2: return "Content"
        case 3: return "Budget"
        case 4: return isWebNetwork ? "Review & Pay" : "Goal"
        case 5: return "Review & Pay"
        default: return ""
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            // Progress bar + "Step X of Y — Label" (only during the wizard).
            if step > 0 {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 4) {
                        ForEach(0..<totalSteps, id: \.self) { i in
                            Capsule()
                                .fill((i + 1) <= displayStep ? Color.lokipsBlue : Color.lokipsBorder)
                                .frame(height: 3)
                        }
                    }
                    HStack(spacing: 0) {
                        Text("Step \(displayStep) of \(totalSteps) — ")
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(.lokipsMuted)
                        Text(stepLabel)
                            .font(LokipsFont.sans(12, .semibold))
                            .foregroundStyle(.lokipsInk)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            }

            ScrollView {
                Group {
                    switch step {
                    case 0:
                        typeStep
                    case 1:
                        stepOne
                    case 2:
                        budgetStep
                    case 3:
                        goalStep
                    case 4:
                        billingStep
                    default:
                        EmptyView()
                    }
                }
                .padding(16)
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Ads Office")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(true)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button(step == 0 ? "Cancel" : "Back") { handleBack() }
                    .font(LokipsFont.sans(16))
                    .foregroundStyle(.lokipsBlue)
            }
        }
        .overlay {
            if showSuccess {
                successDialog
            }
        }
    }

    private func handleBack() {
        if step == 1 && isWebNetwork && subType != nil {
            subType = nil
        } else if step == 4 && isWebNetwork {
            step = 2
        } else if step > 0 {
            step -= 1
        } else {
            dismiss()
        }
    }

    // ─── Step 0: Placement / Type ─────────────────────────────────────────────

    private var typeStep: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Where do you want to advertise?")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Text("Choose a placement for your campaign.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer().frame(height: 4)
            ForEach(AdCampaignType.allCases, id: \.self) { t in
                Button {
                    type = t
                    subType = nil
                    selectedContentId = nil
                    step = 1
                    maybeLoadContent()
                } label: {
                    HStack {
                        Text(wizardTypeName(t))
                            .font(LokipsFont.sans(15, .semibold))
                            .foregroundStyle(.lokipsInk)
                        Spacer()
                        Text("›")
                            .font(LokipsFont.sans(16))
                            .foregroundStyle(.lokipsMuted)
                    }
                    .padding(.horizontal, 24)
                    .padding(.vertical, 14)
                    .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
        }
    }

    // ─── Step 1 (placement-specific) ──────────────────────────────────────────

    @ViewBuilder
    private var stepOne: some View {
        if let t = type {
            if t == .webNetwork && subType == nil {
                subTypeStep
            } else if t == .profile {
                profileStep
            } else {
                contentStep(t)
            }
        }
    }

    // ─── Step 1a: Web Network sub-type ────────────────────────────────────────

    private struct SubTypeOption {
        let id: String
        let name: String
        let desc: String
    }

    private static let webNetworkSubtypes: [SubTypeOption] = [
        SubTypeOption(
            id: "hotspots", name: "Hotspots",
            desc: "Your tool/project appears at the top of search results when users search relevant categories."
        ),
        SubTypeOption(
            id: "spring_boost", name: "Spring Boost",
            desc: "Your tool/project displayed at the top of the Web Network homepage — visible to all users."
        ),
        SubTypeOption(
            id: "recommendation", name: "Recommendation Spots",
            desc: "Your tool/project appears under the Trending and Recommended sections."
        ),
    ]

    private var subTypeStep: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Choose advertising type")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Spacer().frame(height: 4)
            Text("Select how your project will be promoted in Web Network.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer().frame(height: 12)
            ForEach(Self.webNetworkSubtypes, id: \.id) { sub in
                let isExpanded = expandedSubType == sub.id
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Button {
                            subType = sub.id
                            maybeLoadContent()
                        } label: {
                            Text(sub.name)
                                .font(LokipsFont.sans(15, .bold))
                                .foregroundStyle(.lokipsInk)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .buttonStyle(.plain)
                        Button {
                            expandedSubType = isExpanded ? nil : sub.id
                        } label: {
                            ZStack {
                                Circle()
                                    .stroke(isExpanded ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1)
                                    .background(
                                        Circle().fill(isExpanded ? Color.lokipsBlue.opacity(0.1) : .clear)
                                    )
                                    .frame(width: 24, height: 24)
                                Text(isExpanded ? "×" : "?")
                                    .font(LokipsFont.sans(13))
                                    .foregroundStyle(isExpanded ? .lokipsBlue : .lokipsMuted)
                            }
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.vertical, 14)
                    if isExpanded {
                        Text(sub.desc)
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
                            .padding(14)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.lokipsHover)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .padding(.bottom, 4)
                    }
                    Divider().overlay(Color.lokipsBorder)
                }
            }
        }
    }

    // ─── Step 1b: Profile promotion ───────────────────────────────────────────

    private var profileStep: some View {
        let userName = authStore.user.map { $0.name.isEmpty ? $0.username : $0.name } ?? ""
        let userHandle = authStore.user?.username ?? ""
        return VStack(alignment: .leading, spacing: 16) {
            Text("Your profile will be recommended to users across the platform in \"Who to Follow\" sections — visible in social feed and search results. More visibility means more followers and connections.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.lokipsHover)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            VStack(spacing: 8) {
                UserAvatar(name: userName, imageURL: nil, size: 64)
                Text(userName)
                    .font(LokipsFont.sans(16, .bold))
                    .foregroundStyle(.lokipsInk)
                if !userHandle.isEmpty {
                    Text("@\(userHandle)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                }
            }
            .frame(maxWidth: .infinity)
            pillAction("Promote My Profile →", enabled: true) {
                selectedContentId = authStore.user?.id
                durationUnit = "hours"
                duration = 4
                step = 2
            }
        }
    }

    // ─── Step 1c: Content picker ──────────────────────────────────────────────

    @ViewBuilder
    private func contentStep(_ t: AdCampaignType) -> some View {
        let label = contentLabel(t)
        let desc = contentDescription(t, subType)

        if content.loading {
            ProgressView()
                .frame(maxWidth: .infinity)
                .padding(40)
        } else if content.loaded && content.items.isEmpty {
            VStack(alignment: .leading, spacing: 24) {
                Text(desc)
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(.lokipsMuted)
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                VStack(spacing: 6) {
                    Text("No content found")
                        .font(LokipsFont.sans(16, .bold))
                        .foregroundStyle(.lokipsInk)
                    Text(emptyMessage(t))
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 24)
                // No Next button — cannot proceed without content.
            }
        } else {
            VStack(alignment: .leading, spacing: 8) {
                Text(label)
                    .font(LokipsFont.sans(18, .bold))
                    .foregroundStyle(.lokipsInk)
                Text(desc)
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                Spacer().frame(height: 4)
                ForEach(content.items) { item in
                    let isSelected = selectedContentId == item.id
                    Button { selectedContentId = item.id } label: {
                        HStack(spacing: 12) {
                            radioDot(isSelected)
                            if let thumb = item.thumb, let url = URL(string: thumb) {
                                CachedImage(url: url) { phase in
                                    if case .success(let image) = phase {
                                        image.resizable().scaledToFill()
                                    } else {
                                        Color.lokipsHover
                                    }
                                }
                                .frame(width: 52, height: 52)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name)
                                    .font(LokipsFont.sans(14, .bold))
                                    .foregroundStyle(.lokipsInk)
                                    .lineLimit(1)
                                if !item.desc.isEmpty {
                                    Text(item.desc)
                                        .font(LokipsFont.sans(12))
                                        .foregroundStyle(.lokipsMuted)
                                        .lineLimit(1)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(12)
                        .background(isSelected ? Color.lokipsBlue.opacity(0.08) : .clear)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(isSelected ? Color.lokipsBlue : Color.lokipsBorder,
                                        lineWidth: isSelected ? 2 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }
                Spacer().frame(height: 8)
                pillAction("Next →", enabled: selectedContentId != nil) { step = 2 }
            }
        }
    }

    private func radioDot(_ selected: Bool) -> some View {
        Circle()
            .stroke(selected ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: selected ? 6 : 2)
            .frame(width: 20, height: 20)
    }

    private func contentLabel(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed: return "Select a post to promote"
        case .webNetwork: return "Select a tool/project to promote"
        case .videos: return "Select a media post for your ad"
        case .clubs: return "Select a club to promote"
        case .financeOffice: return "Select a funding listing to promote"
        case .profile: return ""
        }
    }

    private func contentDescription(_ type: AdCampaignType, _ subType: String?) -> String {
        switch type {
        case .socialFeed:
            return "Your promoted post will appear on targeted users' social feeds, marked as \"Promoted\". Reach relevant users based on their interests and activity."
        case .webNetwork:
            switch subType {
            case "hotspots":
                return "Your tool will appear at the top of search results when users search matching categories."
            case "spring_boost":
                return "Your tool will be displayed prominently at the top of the Web Network page."
            default:
                return "Your tool will appear in the Trending and Recommended sections."
            }
        case .videos:
            return "Your photo or video will appear as an ad between user videos. Users can skip after a few seconds — just like major platforms."
        case .clubs:
            return "Your club will appear at the top of the Clubs page — in relevant categories and on the homepage. Get more members and visibility."
        case .financeOffice:
            return "Your funding listing will appear at the top of the Finance Office page — visible to potential investors before anything else."
        case .profile:
            return ""
        }
    }

    private func emptyMessage(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed: return "You need to publish posts on Social Feed first."
        case .webNetwork: return "You need to publish tools/projects on Web Network first."
        case .videos: return "You need to post photos or videos on Social Feed first."
        case .clubs: return "You need to create a club first."
        case .financeOffice: return "You need to create a fundraising listing in Finance Office first."
        case .profile: return ""
        }
    }

    // ─── Step 2: Budget ───────────────────────────────────────────────────────

    @ViewBuilder
    private var budgetStep: some View {
        if let t = type {
            if isBoost {
                boostBudgetBody(t)
            } else {
                cpmBudgetBody(t)
            }
        }
    }

    private func boostBudgetBody(_ t: AdCampaignType) -> some View {
        let unit = boostUnit(t)
        let minDur = boostMin(t)
        let rate = boostRate(t)
        let dur = max(duration, minDur)
        let total = Int((Double(dur) * Double(rate)).rounded(.up))
        return VStack(alignment: .leading, spacing: 12) {
            Text("Boost Duration")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Text("Set how long your promotion will be boosted.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer().frame(height: 4)
            Text("Duration (\(unit))")
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.lokipsInk)
            numberField(
                text: Binding(
                    get: { "\(dur)" },
                    set: { duration = max(Int($0.filter(\.isNumber)) ?? minDur, minDur) }
                )
            )
            Text("Minimum: \(minDur) \(unit)")
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)

            estimateCard {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 32) {
                        estimateFigure("\(dur) \(unit)", "Boost duration")
                        estimateFigure("₹\(grouped(total))", "Total cost")
                    }
                    Spacer().frame(height: 12)
                    Divider().overlay(Color.lokipsBorder)
                    Spacer().frame(height: 12)
                    Text(t == .profile ? "Rate: ₹40 per hour" : "Rate: ₹8 per minute (₹240 per 30 min)")
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                }
            }
            pillAction("Next →", enabled: true) { budgetNext(t) }
        }
    }

    private func cpmBudgetBody(_ t: AdCampaignType) -> some View {
        // CPM: daily budget × duration days.
        let cpm = cpmFor(t)
        let daily = max(amount, 200)
        let days = max(duration, 1)
        let total = daily * days
        let units = total / cpm.rate
        let minImp = units * cpm.min
        let maxImp = units * cpm.max
        return VStack(alignment: .leading, spacing: 12) {
            Text("Budget & Duration")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Text("Set your daily budget and campaign duration.")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer().frame(height: 4)

            Text("Daily Budget (₹)")
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.lokipsInk)
            numberField(
                text: Binding(
                    get: { "\(daily)" },
                    set: { amount = max(Int($0.filter(\.isNumber)) ?? 200, 200) }
                )
            )
            Text("Minimum: ₹200/day")
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)

            Spacer().frame(height: 4)
            Text("Duration (days)")
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.lokipsInk)
            HStack(spacing: 6) {
                ForEach([1, 3, 7, 14, 30], id: \.self) { d in
                    let isOn = days == d
                    Button { duration = d } label: {
                        Text("\(d)d")
                            .font(LokipsFont.sans(14, .semibold))
                            .foregroundStyle(isOn ? .white : .lokipsInk)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                            .background(isOn ? Color.lokipsBlue : .clear)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                            .overlay(
                                RoundedRectangle(cornerRadius: 10)
                                    .stroke(isOn ? Color.lokipsBlue : Color.lokipsBorder, lineWidth: 1)
                            )
                    }
                    .buttonStyle(.plain)
                }
            }

            estimateCard {
                HStack(spacing: 12) {
                    estimateFigure("₹\(grouped(total))", "Total cost", expand: true)
                    estimateFigure("\(days)d", "Duration", expand: true)
                    estimateFigure("\(grouped(minImp))–\(grouped(maxImp))", "Est. impressions", expand: true, small: true)
                }
            }
            pillAction("Next →", enabled: true) { budgetNext(t) }
        }
    }

    private func budgetNext(_ t: AdCampaignType) {
        durationUnit = t == .profile ? "hours" : (isBoost ? "minutes" : "days")
        if isWebNetwork {
            goal = .profileVisit
            step = 4
        } else {
            step = 3
        }
    }

    private func numberField(text: Binding<String>) -> some View {
        TextField("", text: text)
            .keyboardType(.numberPad)
            .font(LokipsFont.sans(17))
            .padding(12)
            .background(Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func estimateCard<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("ESTIMATE")
                .font(LokipsFont.sans(11, .bold))
                .foregroundStyle(.lokipsInk)
            Spacer().frame(height: 14)
            content()
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func estimateFigure(_ value: String, _ label: String, expand: Bool = false, small: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value)
                .font(LokipsFont.sans(small ? 13 : 18, .bold))
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(label)
                .font(LokipsFont.sans(12))
                .foregroundStyle(.lokipsMuted)
        }
        .frame(maxWidth: expand ? .infinity : nil, alignment: .leading)
    }

    // ─── Step 3: Goal ─────────────────────────────────────────────────────────

    private struct GoalOption {
        let goal: AdGoal
        let name: String
        let desc: String
    }

    private static let goalOptions: [GoalOption] = [
        GoalOption(goal: .profileVisit, name: "Profile Visits", desc: "Drive users to visit your Lokips profile."),
        GoalOption(goal: .websiteVisit, name: "Website Visits", desc: "Send users to your external website."),
        GoalOption(goal: .message, name: "Messages", desc: "Users can message you directly via DM."),
    ]

    private var goalStep: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Campaign Goal")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
            Text("What do you want from this promotion?")
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer().frame(height: 4)
            ForEach(Self.goalOptions, id: \.goal) { opt in
                let isSelected = goal == opt.goal
                Button { goal = opt.goal } label: {
                    HStack(spacing: 12) {
                        radioDot(isSelected)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(opt.name)
                                .font(LokipsFont.sans(15, .bold))
                                .foregroundStyle(.lokipsInk)
                            Text(opt.desc)
                                .font(LokipsFont.sans(13))
                                .foregroundStyle(.lokipsMuted)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(12)
                    .background(isSelected ? Color.lokipsBlue.opacity(0.08) : .clear)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(isSelected ? Color.lokipsBlue : Color.lokipsBorder,
                                    lineWidth: isSelected ? 2 : 1)
                    )
                }
                .buttonStyle(.plain)
            }
            if goal == .websiteVisit {
                Spacer().frame(height: 8)
                Text("Website URL")
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(.lokipsInk)
                TextField("https://yourwebsite.com", text: $websiteUrl)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .font(LokipsFont.sans(17))
                    .padding(12)
                    .background(Color.lokipsHover)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
            Spacer().frame(height: 12)
            let canNext = goal != nil && (goal != .websiteVisit || !websiteUrl.trimmingCharacters(in: .whitespaces).isEmpty)
            pillAction("Next →", enabled: canNext) { step = 4 }
        }
    }

    // ─── Step 4: Review & Pay ─────────────────────────────────────────────────

    @ViewBuilder
    private var billingStep: some View {
        if let t = type {
            let effDuration = isBoost ? max(duration, boostMin(t)) : max(duration, 1)
            let effAmount = max(amount, 200)
            let totalCost = isBoost ? boostCost(t, effDuration) : effAmount * effDuration
            let typeName = wizardTypeName(t) + subTypeSuffix(subType)

            VStack(alignment: .leading, spacing: 12) {
                Text("Review & Pay")
                    .font(LokipsFont.sans(18, .bold))
                    .foregroundStyle(.lokipsInk)

                // Invoice card
                VStack(spacing: 0) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("CAMPAIGN INVOICE")
                            .font(LokipsFont.sans(11))
                            .foregroundStyle(Color.lokipsBackground.opacity(0.7))
                        Text(typeName)
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.lokipsBackground)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsInk)

                    VStack(spacing: 0) {
                        invoiceRow("Goal", goal.map { prettyGoalName($0) } ?? "—")
                        if goal == .websiteVisit && !websiteUrl.isEmpty {
                            invoiceRow("Website", websiteUrl, isLink: true)
                        }
                        invoiceRow(
                            "Duration",
                            isBoost
                                ? "\(effDuration) \(durationUnit)"
                                : "\(effDuration) day\(effDuration != 1 ? "s" : "")"
                        )
                        if !isBoost {
                            invoiceRow("Daily budget", "₹\(grouped(effAmount))")
                        }
                        HStack {
                            Text("Total")
                                .font(LokipsFont.sans(16, .bold))
                                .foregroundStyle(.lokipsInk)
                            Spacer()
                            Text("₹\(grouped(totalCost))")
                                .font(LokipsFont.sans(24, .bold))
                                .foregroundStyle(.lokipsInk)
                        }
                        .padding(.top, 14)
                        .padding(.bottom, 6)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 4)
                }
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))

                Text("Billing Details")
                    .font(LokipsFont.sans(15, .bold))
                    .foregroundStyle(.lokipsInk)
                    .padding(.top, 8)
                billingField("Full Name *", text: $billingName)
                billingField("Email *", text: $billingEmail, keyboard: .emailAddress)
                billingField("GST Number (optional)", text: $billingGst, capitalized: true)

                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }

                if BuildConfig.purchasesEnabled {
                    pillAction(
                        isSubmitting ? "Processing..." : "Pay ₹\(grouped(totalCost)) →",
                        enabled: !isSubmitting,
                        loading: isSubmitting
                    ) {
                        pay(t, totalCost: totalCost, effDuration: effDuration)
                    }
                } else {
                    Text("Fund campaigns on desktop — they'll appear in your Ads Office here.")
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                        .padding(.top, 6)
                }
            }
        }
    }

    private func billingField(
        _ placeholder: String,
        text: Binding<String>,
        keyboard: UIKeyboardType = .default,
        capitalized: Bool = false
    ) -> some View {
        TextField(placeholder, text: text)
            .keyboardType(keyboard)
            .textInputAutocapitalization(keyboard == .emailAddress ? .never : (capitalized ? .characters : .words))
            .autocorrectionDisabled()
            .font(LokipsFont.sans(17))
            .padding(12)
            .background(Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func invoiceRow(_ label: String, _ value: String, isLink: Bool = false) -> some View {
        HStack {
            Text(label)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsMuted)
            Spacer()
            Text(value)
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(isLink ? .lokipsBlue : .lokipsInk)
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(width: 180, alignment: .trailing)
        }
        .padding(.vertical, 8)
    }

    private func pay(_ t: AdCampaignType, totalCost: Int, effDuration: Int) {
        error = nil
        if billingName.trimmingCharacters(in: .whitespaces).isEmpty
            || billingEmail.trimmingCharacters(in: .whitespaces).isEmpty {
            error = "Please fill in billing name and email."
            return
        }
        if goal == .websiteVisit && !isValidUrl(websiteUrl) {
            error = "Please enter a valid website URL."
            return
        }
        Task { await submit(t, totalCost: totalCost, effDuration: effDuration) }
    }

    /// Create the campaign (server creates it as a draft), then fund it through
    /// the order flow — it activates only when the ads order is paid (dev
    /// auto-settles). Only invoked when `purchasesEnabled` is true.
    private func submit(_ t: AdCampaignType, totalCost: Int, effDuration: Int) async {
        isSubmitting = true
        defer { isSubmitting = false }
        let billing = AdCampaign.Billing(
            name: billingName.isEmpty ? nil : billingName,
            email: billingEmail.isEmpty ? nil : billingEmail,
            gst: billingGst.isEmpty ? nil : billingGst
        )
        let payload = CreateAdCampaignPayload(
            type: t,
            subType: subType,
            contentId: (selectedContentId?.isEmpty == false) ? selectedContentId : nil,
            amount: totalCost,
            durationDays: effDuration,
            goal: goal ?? .profileVisit,
            websiteUrl: websiteUrl.isEmpty ? nil : websiteUrl,
            billing: billing,
            status: .active
        )
        do {
            let campaign = try await adService.create(payload)
            let outcome = await PaymentsService().purchase(kind: "ads", ref: ["campaignId": campaign.id])
            guard outcome == .paid else {
                error = "Payment not completed."
                return
            }
            Haptics.lightTap()
            createdCampaign = campaign
            successMessage = isBoost ? "Boosted!" : "Ad Placed!"
            showSuccess = true
        } catch {
            self.error = "Couldn't create campaign."
        }
    }

    // ─── Success dialog ───────────────────────────────────────────────────────

    private var successDialog: some View {
        ZStack {
            Color.black.opacity(0.4).ignoresSafeArea()
            VStack(spacing: 12) {
                ZStack {
                    Circle()
                        .fill(wizardBlue.opacity(0.1))
                        .frame(width: 72, height: 72)
                        .overlay(Circle().stroke(wizardBlue, lineWidth: 3))
                    Image(systemName: "checkmark")
                        .font(.system(size: 30, weight: .semibold))
                        .foregroundStyle(wizardBlue)
                }
                Text(successMessage)
                    .font(LokipsFont.sans(20, .bold))
                    .foregroundStyle(.lokipsInk)
                Text("Your campaign is now live and running.")
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(.lokipsMuted)
                Spacer().frame(height: 12)
                pillAction("Done", enabled: true) {
                    showSuccess = false
                    ToastCenter.shared.show("Campaign launched", systemImage: "checkmark.circle.fill", tint: .green)
                    if let campaign = createdCampaign {
                        onCreated(campaign)
                    }
                }
            }
            .padding(.horizontal, 36)
            .padding(.vertical, 32)
            .background(Color.lokipsBackground)
            .clipShape(RoundedRectangle(cornerRadius: 20))
            .padding(40)
        }
    }

    // ─── Shared widgets ───────────────────────────────────────────────────────

    private func pillAction(
        _ text: String,
        enabled: Bool,
        loading: Bool = false,
        onClick: @escaping () -> Void
    ) -> some View {
        Button(action: onClick) {
            Group {
                if loading {
                    ProgressView().tint(.white)
                } else {
                    Text(text)
                        .font(LokipsFont.sans(15, .bold))
                        .foregroundStyle(.white)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: 50)
            .background(enabled ? Color.lokipsBlue : Color.lokipsBlueDisabled)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    // ─── Display helpers ──────────────────────────────────────────────────────

    /// Wizard type-picker names — mirror web StepTypeSelect (AdsOffice.tsx:70-77).
    private func wizardTypeName(_ type: AdCampaignType) -> String {
        switch type {
        case .socialFeed: return "Social Feed"
        case .webNetwork: return "Web Network"
        case .videos: return "Ads in Videos"
        case .clubs: return "Clubs"
        case .financeOffice: return "Finance Office"
        case .profile: return "Profile Enrichment"
        }
    }

    private func subTypeSuffix(_ subType: String?) -> String {
        switch subType {
        case "hotspots": return " — Hotspots"
        case "spring_boost": return " — Spring Boost"
        case "recommendation": return " — Recommendation"
        default: return ""
        }
    }

    /// Goal label — mirrors web GOAL_NAMES (src/pages/AdsOffice.tsx:43-47).
    private func prettyGoalName(_ goal: AdGoal) -> String {
        switch goal {
        case .profileVisit: return "Profile Visits"
        case .websiteVisit: return "Website Visits"
        case .message: return "Messages"
        }
    }

    /// Loose web-URL check (Android uses `Patterns.WEB_URL`, which accepts
    /// scheme-less domains).
    private func isValidUrl(_ value: String) -> Bool {
        let trimmed = value.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty, !trimmed.contains(" ") else { return false }
        let candidate = trimmed.contains("://") ? trimmed : "https://\(trimmed)"
        guard let url = URL(string: candidate), let host = url.host else { return false }
        return host.contains(".")
    }

    // ─── Content loading ──────────────────────────────────────────────────────

    /// Load promotable content when entering the content step (skip web-network
    /// sub-type selection and profile, which don't list content).
    private func maybeLoadContent() {
        guard let t = type, step == 1, t != .profile,
              !(t == .webNetwork && subType == nil) else { return }
        Task { await loadContent(t) }
    }

    /// Load the user's promotable items for the chosen campaign type.
    private func loadContent(_ type: AdCampaignType) async {
        let uid = authStore.user?.id
        content = ContentState(loading: true)
        var items: [ContentItem] = []
        switch type {
        case .socialFeed:
            if let uid {
                let posts = (try? await postService.postsByUser(uid, cursor: nil, limit: 20).posts) ?? []
                items = posts.prefix(8).map { p in
                    ContentItem(
                        id: p.id,
                        name: postName(p.content, p.id),
                        desc: RelativeTime.absolute(fromUnixMs: p.createdAt),
                        thumb: p.media.first
                    )
                }
            }
        case .videos:
            if let uid {
                let posts = (try? await postService.postsByUser(uid, cursor: nil, limit: 20).posts) ?? []
                items = posts.filter { !$0.media.isEmpty }.prefix(8).map { p in
                    ContentItem(
                        id: p.id,
                        name: postName(p.content, p.id),
                        desc: p.mediaType == .video ? "Video" : "Photo",
                        thumb: p.media.first
                    )
                }
            }
        case .webNetwork:
            let tools = (try? await toolService.list(ownerId: uid, limit: 50)) ?? []
            items = tools.filter(\.isPublished).map { t in
                ContentItem(
                    id: t.id,
                    name: t.name,
                    desc: t.tagline.isEmpty ? (t.category ?? "") : t.tagline,
                    thumb: t.image
                )
            }
        case .clubs:
            if let uid {
                let clubs = (try? await clubService.clubsByMember(uid)) ?? []
                items = clubs.map { c in
                    ContentItem(
                        id: c.id,
                        name: c.name,
                        desc: c.category ?? String(c.description.prefix(60)),
                        thumb: c.avatar
                    )
                }
            }
        case .financeOffice:
            // No iOS data source for funding listings — renders the
            // "No content found" empty state (backend gap, mirrors Android).
            items = []
        case .profile:
            items = []
        }
        content = ContentState(loading: false, loaded: true, items: items)
    }

    private func postName(_ content: String, _ id: String) -> String {
        if content.trimmingCharacters(in: .whitespaces).isEmpty { return "Post #\(id)" }
        if content.count > 60 { return String(content.prefix(60)) + "…" }
        return content
    }
}
