import SwiftUI

enum ReferRoute: Hashable { case hub, joining, diwali, fest }

extension View {
    /// Apply once, to the root view inside the app's NavigationStack (B8). Never on a pushed screen.
    func referDestinations(store: ReferStore) -> some View {
        navigationDestination(for: ReferRoute.self) { route in
            switch route {
            case .hub: ReferHubView(store: store)
            case .joining: JoiningGiftView(store: store)
            case .diwali: DiwaliGiftView(store: store)
            case .fest: UserFestView(store: store)
            }
        }
    }
}

private enum ReferPopupKind: Identifiable {
    case gifts, ceremony
    var id: Int { self == .gifts ? 0 : 1 }
}

@MainActor private func presentPopup(_ binding: Binding<ReferPopupKind?>, _ kind: ReferPopupKind?) {
    referWithoutSlide { binding.wrappedValue = kind }
}

// MARK: Hub (A4)

struct ReferHubView: View {
    let store: ReferStore

    var body: some View {
        ReferPage(top: 32) {
            Text("Refer & User Fest").referType(.title).foregroundStyle(ReferColor.ink)
            Text("Collect the joining gift after five friends have joined and followed you.")
                .referType(.body).foregroundStyle(ReferColor.muted)
                .frame(maxWidth: 512, alignment: .leading)
                .padding(.top, 12)

            switch store.hub {
            case .idle, .loading:
                ReferLoadingRows().padding(.top, 32)
            case .failed:
                ReferErrorView { Task { await store.loadHub() } }
            case .loaded(let hub):
                cards(hub)
            }
        }
        .referHeader(showsTitle: false)
        .refreshable { await store.loadHub() }
        .task {
            await store.loadHub()
            if let hub = store.hub.value { store.links.track("refer_hub_viewed", Self.states(hub)) }
        }
    }

    @ViewBuilder private func cards(_ hub: ReferHub) -> some View {
        VStack(spacing: 16) {
            NavigationLink(value: ReferRoute.joining) { joiningCard(hub) }
                .buttonStyle(ReferCardButtonStyle())
            if let diwali = hub.diwali, diwali.visible {
                NavigationLink(value: ReferRoute.diwali) { diwaliCard(diwali) }
                    .buttonStyle(ReferCardButtonStyle())
            }
            NavigationLink(value: ReferRoute.fest) { festCard }
                .buttonStyle(ReferCardButtonStyle())
        }
        .padding(.top, 32)
    }

    private func joiningCard(_ hub: ReferHub) -> some View {
        let j = hub.joining
        let title: String = {
            if j.claim != nil { return "Joining gift claimed." }
            if let name = hub.firstName, !name.isEmpty { return "Hey \(name)! Claim your Joining gift now." }
            return "Claim your Joining gift now."
        }()
        return ReferCard {
            HStack(spacing: 12) {
                GiftBoxView(size: .small, mode: .cycle(j.gifts ?? []))
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).referType(.section).foregroundStyle(ReferColor.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    if let claim = j.claim {
                        Text("\(claim.gift.name) · \(claim.gift.detail)").referType(.small).foregroundStyle(ReferColor.muted)
                    } else if j.canClaim {
                        ReferChip(text: "Ready to claim")
                    } else {
                        Text("\(j.joined) of \(j.target) joined · \(j.followed) of \(j.target) followed")
                            .referType(.small).foregroundStyle(ReferColor.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if j.claim != nil {
                    ReferChip(text: "Claimed")
                } else {
                    chevron
                }
            }
        }
    }

    private func diwaliCard(_ d: ReferHub.Diwali) -> some View {
        let ends = d.endsAt.isEmpty ? "" : " · Ends \(ReferDate.display(d.endsAt, long: false))"
        return ReferCard {
            HStack(spacing: 12) {
                GiftBoxView(size: .small, mode: .cycle(d.gifts ?? []))
                VStack(alignment: .leading, spacing: 4) {
                    Text("Diwali Gift").referType(.section).foregroundStyle(ReferColor.ink)
                    Text("Have an idea? Let's build it together.").referType(.small).foregroundStyle(ReferColor.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    if let claim = d.claim {
                        Text("\(claim.gift.name) · \(claim.gift.detail)").referType(.small).foregroundStyle(ReferColor.muted)
                    } else if d.canClaim {
                        ReferChip(text: "Ready to claim")
                    } else if d.hasUpload {
                        Text("\(d.likes) of \(d.target) likes\(ends)").referType(.small).foregroundStyle(ReferColor.muted)
                    } else {
                        Text("Upload a tool to start\(ends)").referType(.small).foregroundStyle(ReferColor.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if d.claim != nil {
                    ReferChip(text: "Claimed")
                } else if d.canClaim {
                    // Grok's "Claim gift" button; the whole card opens the Diwali page.
                    HStack(spacing: 4) {
                        Text("Claim gift")
                        Image(systemName: "arrow.right").font(.system(size: 14, weight: .semibold))
                    }
                    .referType(.smallSemibold)
                    .foregroundStyle(ReferColor.onBlue)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 44)
                    .background(ReferColor.blue, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .fixedSize()
                } else {
                    chevron
                }
            }
        }
    }

    private var festCard: some View {
        ReferCard {
            HStack(spacing: 8) {
                Text("User Fest").referType(.section).foregroundStyle(ReferColor.ink)
                ReferChip(text: "Coming soon")
                Spacer()
                chevron
            }
        }
    }

    private var chevron: some View {
        Image(systemName: "chevron.right")
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(ReferColor.blueInk)
            .frame(width: 20, height: 20)
            .accessibilityHidden(true)
    }

    static func states(_ hub: ReferHub) -> [String: String] {
        let joining = hub.joining.claim != nil ? "claimed" : (hub.joining.canClaim ? "ready" : "in_progress")
        let diwali: String
        if let d = hub.diwali, d.visible {
            diwali = d.claim != nil ? "claimed" : d.canClaim ? "ready" : (d.hasUpload ? "in_progress" : "no_upload")
        } else {
            diwali = "hidden"
        }
        return ["joining_state": joining, "diwali_state": diwali]
    }
}

// MARK: Joining gift (A5)

struct JoiningGiftView: View {
    let store: ReferStore
    @State private var popup: ReferPopupKind?
    @Environment(\.horizontalSizeClass) private var sizeClass

    var body: some View {
        ReferPage {
            switch store.joining {
            case .idle, .loading: ReferLoadingRows(count: 2)
            case .failed: ReferErrorView { Task { await store.loadJoining() } }
            case .loaded(let page): content(page)
            }
        }
        .referHeader()
        .refreshable { await store.loadJoining() }
        .task {
            await store.loadJoining()
            store.links.track("refer_page_viewed", ["page": "joining"])
        }
        .fullScreenCover(item: $popup) { kind in
            Group {
                switch kind {
                case .gifts:
                    ReferGiftsPopup(
                        description: "You receive one of these after five friends have joined and followed you. One gift is picked for you when you open the box.",
                        gifts: store.joining.value?.gifts ?? [],
                        close: { popup = nil })
                case .ceremony:
                    ReferCeremonyPopup(campaign: .joining, store: store, close: { popup = nil })
                }
            }
            .presentationBackground(.clear)
        }
    }

    @ViewBuilder private func content(_ page: JoiningGift) -> some View {
        GiftBoxView(size: .stage, mode: .cycle(page.gifts))
            .frame(maxWidth: .infinity)
        Text("Joining gift").referType(.title).foregroundStyle(ReferColor.ink).padding(.top, 16)
        Text("Invite five friends to Lokips. When each of them has joined and followed you, you receive one gift from the list.")
            .referType(.body).foregroundStyle(ReferColor.muted)
            .frame(maxWidth: 512, alignment: .leading)
            .padding(.top, 8)

        actions(page).padding(.top, 16)

        ReferPeopleTable(title: "Sign up", people: page.joined, target: page.target, status: "Joined", store: store)
            .padding(.top, 24)
        ReferPeopleTable(title: "Followed you", people: page.followed, target: page.target, status: "Following", store: store)
            .padding(.top, 24)

        if let claim = page.claim {
            ReferClaimedCard(claim: claim, note: "This joining gift cannot be claimed again.").padding(.top, 24)
        } else {
            claimButton(enabled: page.canClaim, reason: page.reason).padding(.top, 24)
        }
        ReferRules(rules: ReferRuleText.joining)
    }

    @ViewBuilder private func actions(_ page: JoiningGift) -> some View {
        let seeAll = Button("See all gifts") {
            presentPopup($popup, .gifts)
            store.links.track("refer_gifts_viewed", ["page": "joining"])
        }
        .buttonStyle(ReferButtonStyle(kind: .secondary, fullWidth: sizeClass != .regular))
        let link = ReferLinkBox(label: "Invite link", url: page.inviteUrl, shareText: "Join me on Lokips.", store: store, page: "joining")
        if sizeClass == .regular {
            HStack(spacing: 12) { seeAll; link }
        } else {
            VStack(spacing: 16) { seeAll; link }
        }
    }

    private func claimButton(enabled: Bool, reason: String?) -> some View {
        VStack(spacing: 8) {
            Button { presentPopup($popup, .ceremony) } label: {
                HStack(spacing: 8) {
                    Text("Claim reward")
                    Image(systemName: "arrow.right").font(.system(size: 14, weight: .semibold))
                }
            }
            .buttonStyle(ReferButtonStyle(kind: .filled, fullWidth: true))
            .disabled(!enabled)
            if !enabled, let reason {
                Text(reason).referType(.small).foregroundStyle(ReferColor.muted)
                    .multilineTextAlignment(.center).frame(maxWidth: .infinity)
            }
        }
    }
}

// MARK: Diwali Gift (A6)

struct DiwaliGiftView: View {
    let store: ReferStore
    @State private var popup: ReferPopupKind?
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ReferPage {
            switch store.diwali {
            case .idle, .loading: ReferLoadingRows(count: 2)
            case .failed: ReferErrorView { Task { await store.loadDiwali() } }
            case .loaded(let page): content(page)
            }
        }
        .referHeader()
        .refreshable { await store.loadDiwali() }
        .task {
            await store.loadDiwali()
            store.links.track("refer_page_viewed", ["page": "diwali"])
        }
        .fullScreenCover(item: $popup) { kind in
            Group {
                switch kind {
                case .gifts:
                    ReferGiftsPopup(
                        description: "You receive one of these after ten friends have liked your tool, agent, or project. One gift is picked for you when you open the box.",
                        gifts: store.diwali.value?.gifts ?? [],
                        close: { popup = nil })
                case .ceremony:
                    ReferCeremonyPopup(campaign: .diwali, store: store, close: { popup = nil })
                }
            }
            .presentationBackground(.clear)
        }
    }

    @ViewBuilder private func content(_ page: DiwaliGift) -> some View {
        if page.ended {
            GiftBoxView(size: .stage, mode: .hold(nil, open: false)).frame(maxWidth: .infinity)
            Text("Diwali Gift").referType(.title).foregroundStyle(ReferColor.ink).padding(.top, 16)
            Text("The Diwali Gift has ended.").referType(.body).foregroundStyle(ReferColor.muted).padding(.top, 8)
            if let claim = page.claim {
                ReferClaimedCard(claim: claim, note: "This Diwali gift cannot be claimed again.").padding(.top, 24)
            }
            Button("Back") { dismiss() }
                .buttonStyle(ReferButtonStyle(kind: .secondary))
                .padding(.top, 24)
        } else {
            running(page)
        }
    }

    @ViewBuilder private func running(_ page: DiwaliGift) -> some View {
        GiftBoxView(size: .stage, mode: .cycle(page.gifts)).frame(maxWidth: .infinity)
        Text("Diwali Gift").referType(.title).foregroundStyle(ReferColor.ink).padding(.top, 16)
        Text("Have an idea? Let's build it together.")
            .referType(.body).foregroundStyle(ReferColor.muted).padding(.top, 8)
        Text("Upload your AI tool, agent, or AI project on Web Network. Invite ten friends to like it, and you receive a surprise gift.")
            .referType(.body).foregroundStyle(ReferColor.muted)
            .frame(maxWidth: 512, alignment: .leading)
            .padding(.top, 12)
        if !page.endsAt.isEmpty {
            Text("Ends \(ReferDate.display(page.endsAt, long: true))")
                .referType(.smallSemibold).foregroundStyle(ReferColor.blueInk).padding(.top, 12)
        }

        if let upload = page.upload {
            actions(page, upload: upload).padding(.top, 16)
            Button { if let url = upload.url { store.links.openURL(url) } } label: {
                ReferCard {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("On Web Network").referType(.smallSemibold).foregroundStyle(ReferColor.blueInk)
                        Text(upload.name).referType(.section).foregroundStyle(ReferColor.ink).padding(.top, 2)
                        Text(upload.kindLabel).referType(.small).foregroundStyle(ReferColor.muted)
                    }
                }
            }
            .buttonStyle(ReferCardButtonStyle())
            .padding(.top, 24)
            ReferPeopleTable(title: "Likes", people: page.likes, target: page.target, status: "Liked", store: store)
                .padding(.top, 24)
        } else {
            Button("See all gifts") {
                presentPopup($popup, .gifts)
                store.links.track("refer_gifts_viewed", ["page": "diwali"])
            }
                .buttonStyle(ReferButtonStyle(kind: .secondary, fullWidth: true))
                .padding(.top, 16)
            ReferCard {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Upload your AI tool, agent or AI project on Web Network to start.")
                        .referType(.body).foregroundStyle(ReferColor.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Button("Upload on Web Network") { store.links.openWebNetworkUpload() }
                        .buttonStyle(ReferButtonStyle(kind: .filled))
                }
            }
            .padding(.top, 24)
        }

        if let claim = page.claim {
            ReferClaimedCard(claim: claim, note: "This Diwali gift cannot be claimed again.").padding(.top, 24)
        } else if page.upload != nil {
            VStack(spacing: 8) {
                Button { presentPopup($popup, .ceremony) } label: {
                    HStack(spacing: 8) {
                        Text("Claim gift")
                        Image(systemName: "arrow.right").font(.system(size: 14, weight: .semibold))
                    }
                }
                .buttonStyle(ReferButtonStyle(kind: .filled, fullWidth: true))
                .disabled(!page.canClaim)
                if !page.canClaim, let reason = page.reason {
                    Text(reason).referType(.small).foregroundStyle(ReferColor.muted)
                        .multilineTextAlignment(.center).frame(maxWidth: .infinity)
                }
            }
            .padding(.top, 24)
        }

        ReferRules(rules: ReferRuleText.diwali)

        Rectangle().fill(ReferColor.line).frame(height: 1).padding(.top, 32)
        Text("What is Developer Help?").referType(.section).foregroundStyle(ReferColor.ink).padding(.top, 24)
        Text("A team of experienced engineers to consult and help you, at no cost, for one month.")
            .referType(.body).foregroundStyle(ReferColor.muted)
            .frame(maxWidth: 512, alignment: .leading)
            .padding(.top, 8)
    }

    @ViewBuilder private func actions(_ page: DiwaliGift, upload: DiwaliGift.Upload) -> some View {
        let seeAll = Button("See all gifts") {
            presentPopup($popup, .gifts)
            store.links.track("refer_gifts_viewed", ["page": "diwali"])
        }
        .buttonStyle(ReferButtonStyle(kind: .secondary, fullWidth: sizeClass != .regular))
        if let url = upload.url {
            let link = ReferLinkBox(label: "Share link", url: url, shareText: "Have an idea? Let's build it together.", store: store, page: "diwali")
            if sizeClass == .regular {
                HStack(spacing: 12) { seeAll; link }
            } else {
                VStack(spacing: 16) { seeAll; link }
            }
        } else {
            seeAll
        }
    }
}

// MARK: User Fest (A7)

struct UserFestView: View {
    let store: ReferStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ReferPage {
            Text("User Fest").referType(.smallSemibold).foregroundStyle(ReferColor.blueInk)
            Text("Coming soon").referType(.title).foregroundStyle(ReferColor.ink).padding(.top, 8)
            Button("Back to Refer & User Fest") { dismiss() }
                .buttonStyle(ReferButtonStyle(kind: .secondary))
                .padding(.top, 24)
        }
        .referHeader()
        .task { store.links.track("refer_page_viewed", ["page": "fest"]) }
    }
}
