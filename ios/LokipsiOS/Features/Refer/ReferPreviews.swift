#if DEBUG
import SwiftUI

/// B11: every state in Part E, for the canvas. Sample people and gifts live here and nowhere else, and all of this
/// is inside `#if DEBUG`, so none of it reaches TestFlight or the App Store.
struct PreviewReferAPI: ReferAPI {
    enum Joining { case empty, inProgress, ready, claimed }
    enum Diwali { case noUpload, inProgress, ready, claimed, ended }
    enum ClaimAnswer { case gift, alreadyClaimed, noNetwork }

    var joiningState: Joining = .inProgress
    var diwaliState: Diwali = .inProgress
    var claimAnswer: ClaimAnswer = .gift

    private static func gift(_ id: String, _ name: String, _ detail: String, _ chance: Double, _ label: String,
                             mark: ReferGift.Mark = .letter) -> ReferGift {
        ReferGift(id: id, name: name, detail: detail, mark: mark, imageUrl: nil,
                  chance: chance, chanceLabel: label, available: true)
    }

    private static let joiningGifts = [
        gift("portfolio", "Portfolio", "1 month free", 0.244, "24.4%"),
        gift("help", "Developer Help", "1 month, free", 0.244, "24.4%"),
        gift("prime", "Amazon Prime", "1 month", 0.01, "1%"),
    ]
    private static let diwaliGifts = [
        gift("help", "Developer Help", "1 month, free", 0.999, "99.9%", mark: .letterDark),
        gift("claude", "Claude Max", "Free", 0.0003, "1 in 3,000"),
    ]
    private static let friends = ["Aisha Khan", "Rohan Iyer", "Meher Kulkarni", "Kabir Das", "Sara Qureshi",
                                  "Neel Joshi", "Isha Menon", "Arjun Patel", "Zoya Khan", "Dev Nair"]
        .enumerated()
        .map { ReferPerson(userId: "u\($0.offset)", name: $0.element,
                           handle: $0.element.split(separator: " ")[0].lowercased(), avatarUrl: nil) }

    private static func claimed(_ gift: ReferGift) -> ReferClaim {
        ReferClaim(id: "claim", gift: gift, claimedAt: "2026-11-04T11:20:00+05:30",
                   deliveryNote: "Your Portfolio plan is on until 4 Dec 2026.", status: "active")
    }

    func hub() async throws -> ReferHub {
        ReferHub(
            firstName: "Gocha",
            joining: .init(joined: joiningState == .empty ? 0 : joiningState == .inProgress ? 3 : 5,
                           followed: joiningState == .empty ? 0 : joiningState == .inProgress ? 2 : 5,
                           target: 5, canClaim: joiningState == .ready,
                           claim: joiningState == .claimed ? Self.claimed(Self.joiningGifts[0]) : nil,
                           gifts: Self.joiningGifts),
            diwali: diwaliState == .ended ? nil : .init(
                visible: true, endsAt: "2026-11-12T23:59:59+05:30", hasUpload: diwaliState != .noUpload,
                likes: diwaliState == .inProgress ? 6 : 10, target: 10, canClaim: diwaliState == .ready,
                claim: diwaliState == .claimed ? Self.claimed(Self.diwaliGifts[0]) : nil,
                gifts: Self.diwaliGifts)
        )
    }

    func joining() async throws -> JoiningGift {
        let joined = joiningState == .empty ? 0 : joiningState == .inProgress ? 3 : 5
        let followed = joiningState == .empty ? 0 : joiningState == .inProgress ? 2 : 5
        return JoiningGift(
            inviteCode: "gocha7k2", inviteUrl: URL(string: "https://lokips.com/invite/gocha7k2")!, target: 5,
            joined: Array(Self.friends.prefix(joined)), followed: Array(Self.friends.prefix(followed)),
            gifts: Self.joiningGifts, canClaim: joiningState == .ready,
            reason: joiningState == .inProgress ? "3 more friends need to follow you." : nil,
            claim: joiningState == .claimed ? Self.claimed(Self.joiningGifts[0]) : nil)
    }

    func diwali() async throws -> DiwaliGift {
        let likes = diwaliState == .noUpload ? 0 : diwaliState == .inProgress ? 6 : 10
        return DiwaliGift(
            startsAt: "2026-11-03T00:00:00+05:30", endsAt: "2026-11-12T23:59:59+05:30", ended: diwaliState == .ended,
            upload: diwaliState == .noUpload ? nil : .init(id: "t1", name: "Desk Agent", kind: "agent",
                                                           url: URL(string: "https://lokips.com/tool/desk-agent")),
            likes: Array(Self.friends.prefix(likes)), target: 10, gifts: Self.diwaliGifts,
            canClaim: diwaliState == .ready, reason: diwaliState == .inProgress ? "4 more likes needed." : nil,
            claim: diwaliState == .claimed ? Self.claimed(Self.diwaliGifts[0]) : nil)
    }

    func claim(_ campaign: ReferCampaign, idempotencyKey: UUID) async throws -> ReferClaim {
        switch claimAnswer {
        case .gift: return Self.claimed(campaign == .joining ? Self.joiningGifts[0] : Self.diwaliGifts[0])
        case .alreadyClaimed: throw ReferAPIError(code: "already_claimed", message: "You've already claimed this gift.")
        case .noNetwork: throw URLError(.notConnectedToInternet)
        }
    }

    func invite(code: String) async throws -> ReferInviter {
        ReferInviter(inviter: .init(userId: "u42", firstName: "Gocha", name: "Gocha Sharma", handle: "gocha", avatarUrl: nil))
    }

    func registerDevice(deviceCheckToken: String) async throws {}
}

@MainActor private func previewStore(_ api: PreviewReferAPI = PreviewReferAPI()) -> ReferStore {
    ReferStore(api: api, links: ReferLinks(openProfile: { _ in }, openWebNetworkUpload: {}, openURL: { _ in },
                                           showToast: { _ in }, track: { _, _ in }))
}

@MainActor private func previewStack<Content: View>(_ store: ReferStore, @ViewBuilder _ content: () -> Content) -> some View {
    NavigationStack { content().referDestinations(store: store) }
}

#Preview("Hub, in progress") { let s = previewStore(); return previewStack(s) { ReferHubView(store: s) } }
#Preview("Hub, ready") {
    let s = previewStore(.init(joiningState: .ready, diwaliState: .ready))
    return previewStack(s) { ReferHubView(store: s) }
}
#Preview("Hub, claimed") {
    let s = previewStore(.init(joiningState: .claimed, diwaliState: .claimed))
    return previewStack(s) { ReferHubView(store: s) }
}
#Preview("Hub, Diwali over") {
    let s = previewStore(.init(diwaliState: .ended))
    return previewStack(s) { ReferHubView(store: s) }
}
#Preview("Joining, 0 of 5") { let s = previewStore(.init(joiningState: .empty)); return previewStack(s) { JoiningGiftView(store: s) } }
#Preview("Joining, 3 and 2") { let s = previewStore(); return previewStack(s) { JoiningGiftView(store: s) } }
#Preview("Joining, ready") { let s = previewStore(.init(joiningState: .ready)); return previewStack(s) { JoiningGiftView(store: s) } }
#Preview("Joining, claimed") { let s = previewStore(.init(joiningState: .claimed)); return previewStack(s) { JoiningGiftView(store: s) } }
#Preview("Diwali, no upload") { let s = previewStore(.init(diwaliState: .noUpload)); return previewStack(s) { DiwaliGiftView(store: s) } }
#Preview("Diwali, 6 of 10") { let s = previewStore(); return previewStack(s) { DiwaliGiftView(store: s) } }
#Preview("Diwali, ready") { let s = previewStore(.init(diwaliState: .ready)); return previewStack(s) { DiwaliGiftView(store: s) } }
#Preview("Diwali, claimed") { let s = previewStore(.init(diwaliState: .claimed)); return previewStack(s) { DiwaliGiftView(store: s) } }
#Preview("Diwali, ended") { let s = previewStore(.init(diwaliState: .ended)); return previewStack(s) { DiwaliGiftView(store: s) } }
#Preview("User Fest") { let s = previewStore(); return previewStack(s) { UserFestView(store: s) } }
#Preview("Claim: already claimed") {
    let s = previewStore(.init(joiningState: .ready, claimAnswer: .alreadyClaimed))
    return previewStack(s) { JoiningGiftView(store: s) }
}
#Preview("Claim: no network") {
    let s = previewStore(.init(joiningState: .ready, claimAnswer: .noNetwork))
    return previewStack(s) { JoiningGiftView(store: s) }
}
#endif
