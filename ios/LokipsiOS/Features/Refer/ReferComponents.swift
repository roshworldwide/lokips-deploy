import SwiftUI
import UIKit

// MARK: Header (A3)

struct ReferHeader: ViewModifier {
    @Environment(\.dismiss) private var dismiss
    var showsTitle = true

    func body(content: Content) -> some View {
        content
            .navigationBarTitleDisplayMode(.inline)
            .toolbarRole(.editor)                       // back chevron without the "Back" text
            .toolbarBackground(ReferColor.surface, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .tint(ReferColor.ink)                       // the back chevron in ink
            .toolbar {
                if showsTitle {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { dismiss() } label: {
                            Text("Refer & User Fest").referType(.section).foregroundStyle(ReferColor.blueInk)
                        }
                        .accessibilityHint("Goes back to Refer & User Fest")
                    }
                }
            }
    }
}

extension View {
    func referHeader(showsTitle: Bool = true) -> some View { modifier(ReferHeader(showsTitle: showsTitle)) }
}

/// The page column: 16 at the sides, at most 768 wide, centred.
struct ReferPage<Content: View>: View {
    var top: CGFloat = 24
    @ViewBuilder var content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) { content }
                .padding(.horizontal, 16)
                .padding(.top, top)
                .padding(.bottom, 64)
                .frame(maxWidth: 768, alignment: .leading)
                .frame(maxWidth: .infinity)
        }
        .background(ReferColor.paper.ignoresSafeArea())
    }
}

// MARK: Loading and errors

struct ReferLoadingRows: View {
    var count = 3
    var body: some View {
        VStack(spacing: 16) {
            ForEach(0..<count, id: \.self) { _ in
                RoundedRectangle(cornerRadius: 28, style: .continuous)
                    .fill(ReferColor.blueSoft.opacity(0.6))
                    .frame(height: 96)
            }
        }
        .accessibilityLabel("Loading")
    }
}

struct ReferErrorView: View {
    let retry: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Couldn't load this.").referType(.body).foregroundStyle(ReferColor.muted)
            Button("Try again", action: retry).buttonStyle(ReferButtonStyle(kind: .secondary))
        }
        .padding(.top, 24)
    }
}

// MARK: Invite link box (A9)

struct ReferLinkBox: View {
    let label: String            // "Invite link" or "Share link"
    let url: URL
    let shareText: String        // "Join me on Lokips."
    let store: ReferStore
    let page: String

    private var shown: String {
        url.absoluteString.replacingOccurrences(of: "https://", with: "")
    }

    var body: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).referType(.tiny).foregroundStyle(ReferColor.blueInk)
                Text(shown).referType(.smallMedium).foregroundStyle(ReferColor.ink)
                    .lineLimit(1).truncationMode(.tail)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            ShareLink(item: url, message: Text(shareText)) {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(ReferColor.ink)
                    .frame(width: 44, height: 44)
                    .background(ReferColor.surface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1) }
            }
            .buttonStyle(.plain)
            .simultaneousGesture(TapGesture().onEnded {
                store.links.track("refer_link_shared", ["page": page, "method": "share"])
            })
            .accessibilityLabel(label == "Invite link" ? "Share invite link" : "Share link")

            Button("Copy") {
                UIPasteboard.general.string = url.absoluteString
                store.links.showToast(label == "Invite link" ? "Invite link copied." : "Link copied.")
                store.links.track("refer_link_shared", ["page": page, "method": "copy"])
            }
            .buttonStyle(ReferButtonStyle(kind: .filled))
            .accessibilityLabel(label == "Invite link" ? "Copy invite link" : "Copy link")
        }
        .padding(.leading, 12)
        .padding(.trailing, 4)
        .padding(.vertical, 4)
        .background(ReferColor.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1) }
    }
}

// MARK: Progress bar and tables (A10)

struct ReferMeter: View {
    let value: Int
    let target: Int

    var body: some View {
        GeometryReader { geo in
            let fraction = target > 0 ? min(1, CGFloat(value) / CGFloat(target)) : 0
            ZStack(alignment: .leading) {
                Capsule().fill(ReferColor.blueSoft)
                Capsule().fill(ReferColor.blue).frame(width: geo.size.width * fraction)
            }
            .animation(.refer(0.25), value: fraction)
        }
        .frame(height: 8)
        .accessibilityElement()
        .accessibilityLabel("\(value) of \(target)")
    }
}

struct ReferPeopleTable: View {
    let title: String            // "Sign up", "Followed you", "Likes"
    let people: [ReferPerson]
    let target: Int
    let status: String           // "Joined", "Following", "Liked"
    let store: ReferStore

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(title).referType(.section).foregroundStyle(ReferColor.ink)
                Spacer()
                Text("\(min(people.count, target)) of \(target)")
                    .referType(.smallMedium).monospacedDigit().foregroundStyle(ReferColor.muted)
            }
            ReferMeter(value: min(people.count, target), target: target)

            VStack(spacing: 0) {
                HStack {
                    Text("Name"); Spacer(); Text("Status")
                }
                .referType(.tiny).foregroundStyle(ReferColor.faint)
                .padding(.horizontal, 16).padding(.vertical, 8)
                Divider().overlay(ReferColor.line)

                let shown = Array(people.prefix(target))
                ForEach(Array(shown.enumerated()), id: \.element.id) { offset, person in
                    Button { store.links.openProfile(person.handle) } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(person.displayName).referType(.smallSemibold).foregroundStyle(ReferColor.ink)
                                Text("@\(person.handle)").referType(.small).foregroundStyle(ReferColor.muted)
                            }
                            Spacer()
                            Text(status).referType(.smallMedium).foregroundStyle(ReferColor.blueInk)
                        }
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(person.displayName), @\(person.handle), \(status)")
                    if offset < target - 1 { Divider().overlay(ReferColor.line) }
                }
                ForEach(shown.count..<max(target, shown.count), id: \.self) { slot in
                    HStack {
                        Text("Waiting"); Spacer(); Text("—")
                    }
                    .referType(.small).foregroundStyle(ReferColor.faint)
                    .padding(.horizontal, 16).padding(.vertical, 12)
                    .accessibilityElement(children: .combine)
                    if slot < target - 1 { Divider().overlay(ReferColor.line) }
                }
            }
            .background(ReferColor.surface)
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 28, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1) }
        }
    }
}

// MARK: Rules (A11)

struct ReferRules: View {
    let rules: [String]
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Rules").referType(.section).foregroundStyle(ReferColor.ink)
            ForEach(rules, id: \.self) { rule in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Circle().fill(ReferColor.muted).frame(width: 4, height: 4).alignmentGuide(.firstTextBaseline) { $0[.bottom] + 1.5 }
                    Text(rule).referType(.small).foregroundStyle(ReferColor.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(.top, 24)
    }
}

enum ReferRuleText {
    static let joining = [
        "Invite five friends who are new to Lokips. Each one signs up with your link and follows you.",
        "Each friend signs up on their own phone. Extra accounts made on the same phone don't count.",
        "Friends count only while they still follow you when you claim.",
        "You can claim one joining gift. It's picked for you when you open the box.",
        "Lokips can cancel a gift if the signups aren't real.",
    ]
    static let diwali = [
        "Upload your own AI tool, agent or AI project on Web Network.",
        "Ten different people like it, each on their own phone. Your own like doesn't count.",
        "Runs from 3 November to 12 November 2026, ending at 11:59 pm IST.",
        "You can claim one Diwali gift. It's picked for you when you open the box.",
        "Lokips can cancel a gift if the likes aren't real.",
    ]
}

// MARK: Gift badge: 44 box; an image sits at 36 inside a bordered box, a "D" tile fills it

struct ReferGiftBadge: View {
    let gift: ReferGift
    var body: some View {
        if gift.mark == .image {
            ReferGiftTile(gift: gift)
                .frame(width: 36, height: 36)
                .frame(width: 44, height: 44)
                .background(ReferColor.surface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1) }
        } else {
            ReferGiftTile(gift: gift).frame(width: 44, height: 44)
        }
    }
}

// MARK: Claimed card (A5)

struct ReferClaimedCard: View {
    let claim: ReferClaim
    let note: String     // "This joining gift cannot be claimed again."

    var body: some View {
        ReferCard {
            HStack(alignment: .top, spacing: 12) {
                ReferGiftBadge(gift: claim.gift)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Claimed").referType(.smallSemibold).foregroundStyle(ReferColor.blueInk)
                    Text(note).referType(.small).foregroundStyle(ReferColor.muted)
                    (Text(claim.gift.name).foregroundStyle(ReferColor.ink)
                     + Text(" · \(claim.gift.detail)").foregroundStyle(ReferColor.muted))
                        .referType(.section)
                    if let delivery = claim.deliveryNote {
                        Text(delivery).referType(.small).foregroundStyle(ReferColor.muted).padding(.top, 2)
                    }
                }
            }
        }
    }
}

// MARK: Pop-ups (A12)

/// Shows `content` as a centred card over the scrim, without the full-screen slide.
extension View {
    func referPopup<Popup: View>(isPresented: Binding<Bool>, @ViewBuilder popup: @escaping () -> Popup) -> some View {
        fullScreenCover(isPresented: isPresented) {
            popup().presentationBackground(.clear)
        }
    }
}

/// Changes a pop-up's presented state without the default slide-up animation.
@MainActor func referWithoutSlide(_ change: () -> Void) {
    var transaction = Transaction()
    transaction.disablesAnimations = true
    withTransaction(transaction, change)
}

struct ReferPopupCard<Content: View>: View {
    let title: String
    let description: String
    var canClose: () -> Bool = { true }     // the ceremony says no while "Opening…"
    let close: () -> Void
    @ViewBuilder var content: Content
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { geo in
            ZStack {
                ReferColor.scrim
                    .ignoresSafeArea()
                    .opacity(shown ? 1 : 0)
                    .onTapGesture { dismissAnimated() }
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top, spacing: 12) {
                        Text(title).referType(.heading).foregroundStyle(ReferColor.ink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.top, 10)
                        Button(action: dismissAnimated) {
                            Image(systemName: "xmark").font(.system(size: 18, weight: .semibold))
                                .foregroundStyle(ReferColor.ink)
                                .frame(width: 44, height: 44)
                        }
                        .accessibilityLabel("Close")
                    }
                    Text(description).referType(.small).foregroundStyle(ReferColor.muted)
                        .padding(.top, 8)
                        .fixedSize(horizontal: false, vertical: true)
                    ScrollView {
                        content.frame(maxWidth: .infinity)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    .padding(.top, 16)
                }
                .padding(16)
                .frame(maxWidth: 448)
                // As Grok's dialog: at most 640 tall, and always 16 clear of the screen's top and bottom.
                .frame(maxHeight: min(640, max(240, geo.size.height - 32)))
                .fixedSize(horizontal: false, vertical: true)
                .background(ReferColor.surface, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
                .overlay { RoundedRectangle(cornerRadius: 32, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1) }
                .shadow(color: Color(red: 18 / 255, green: 32 / 255, blue: 51 / 255).opacity(0.08), radius: 16, y: 12)
                .padding(.horizontal, 16)
                .opacity(shown ? 1 : 0)
                .scaleEffect(shown || reduceMotion ? 1 : 0.97)
                .accessibilityAddTraits(.isModal)
                .accessibilityAction(.escape, dismissAnimated)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .onAppear { withAnimation(.refer(0.2)) { shown = true } }
    }

    private func dismissAnimated() {
        guard canClose() else { return }
        withAnimation(.refer(0.15)) { shown = false }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(150))
            referWithoutSlide(close)
        }
    }
}

/// "See all gifts" (A12).
struct ReferGiftsPopup: View {
    let description: String
    let gifts: [ReferGift]
    let close: () -> Void

    var body: some View {
        ReferPopupCard(title: "Gifts", description: description, close: close) {
            VStack(spacing: 8) {
                ForEach(gifts) { gift in
                    HStack(spacing: 12) {
                        ReferGiftBadge(gift: gift)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(gift.name).referType(.smallSemibold).foregroundStyle(ReferColor.ink)
                            Text(gift.detail).referType(.small).foregroundStyle(ReferColor.muted)
                        }
                        Spacer(minLength: 8)
                        Text(gift.isAvailable ? (gift.chanceLabel ?? "") : "Out of stock")
                            .referType(.small).monospacedDigit().foregroundStyle(ReferColor.muted)
                    }
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1) }
                    .opacity(gift.isAvailable ? 1 : 0.5)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(gift.isAvailable
                        ? "\(gift.name), \(gift.detail), chance \(gift.chanceLabel ?? "")"
                        : "\(gift.name), \(gift.detail), out of stock")
                }
            }
        }
    }
}

/// "Your gift" (A12): the box, the claim, the reveal. The claim itself runs in the store (B4).
struct ReferCeremonyPopup: View {
    let campaign: ReferCampaign
    let store: ReferStore
    let close: () -> Void

    @State private var ready = false
    private var ceremony: ReferStore.Ceremony { store.ceremony(campaign) }
    private var claim: ReferClaim? { if case .revealed(let c) = ceremony { c } else { nil } }

    var body: some View {
        ReferPopupCard(
            title: claim?.gift.name ?? "Your gift",
            description: claim?.gift.detail ?? "Tap to open",
            canClose: { store.ceremony(campaign) != .opening },     // wait for the answer
            close: {
                store.closeCeremony(campaign)                          // reloads the page and the hub
                close()
            }
        ) {
            VStack(spacing: 8) {
                Button { store.openBox(campaign) } label: {
                    GiftBoxView(size: .stage, mode: .hold(claim?.gift, open: claim != nil))
                }
                // Not `.plain`, which dims a disabled button: the opened box is disabled, and it looked faded next
                // to the design (`design/07-opened.png`) at the moment that matters most.
                .buttonStyle(ReferCardButtonStyle())
                .disabled(!ready || !(ceremony == .waiting || ceremony == .failed))
                .accessibilityLabel(claim == nil ? "Tap to open" : "Gift opened")

                switch ceremony {
                case .waiting, .refused:
                    Text("Tap to open").referType(.smallSemibold).foregroundStyle(ReferColor.blueInk)
                case .opening:
                    Text("Opening…").referType(.smallSemibold).foregroundStyle(ReferColor.blueInk)
                case .failed:
                    Text("Couldn't open your gift. Tap to try again.")
                        .referType(.smallSemibold).foregroundStyle(ReferColor.blueInk).multilineTextAlignment(.center)
                case .revealed(let c):
                    (Text(c.gift.name).foregroundStyle(ReferColor.ink)
                     + Text(" · \(c.gift.detail)").foregroundStyle(ReferColor.muted))
                        .referType(.section).multilineTextAlignment(.center)
                    if let delivery = c.deliveryNote {
                        Text(delivery).referType(.small).foregroundStyle(ReferColor.muted).multilineTextAlignment(.center)
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .sensoryFeedback(.success, trigger: claim?.id)
        }
        .task {
            store.links.track("refer_claim_started", ["campaign": campaign.rawValue])
            try? await Task.sleep(for: .milliseconds(400))   // A12 step 2
            ready = true
        }
        .onChange(of: ceremony) { _, now in
            // The server refused (A12 step 5): close, show its message, and reload.
            if case .refused(let message) = now {
                store.links.showToast(message)
                store.closeCeremony(campaign)
                referWithoutSlide(close)
            }
        }
    }
}
