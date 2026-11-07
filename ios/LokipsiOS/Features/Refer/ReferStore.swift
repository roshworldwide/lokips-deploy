import Foundation
import Observation

/// `refer_v1` (D2). There is no remote flag service in the app, so like `settings_v2` it reads a `UserDefaults` key
/// and falls back to `defaultOn`. On, unlike the pack's D2: the server is live, the owner asked for the row to be
/// in the build (Android's flag is on for the same reason), and off would mean nobody could ever reach it.
enum ReferFeatureFlags {
    static let key = "refer_v1"
    static let defaultOn = true
    static var isOn: Bool { (UserDefaults.standard.object(forKey: key) as? Bool) ?? defaultOn }
}

enum ReferLoad<Value> {
    case idle, loading, loaded(Value), failed

    var value: Value? { if case .loaded(let value) = self { value } else { nil } }
}

/// The app's own actions the Refer screens need. Fill these in where the store is created.
struct ReferLinks {
    var openProfile: (_ handle: String) -> Void
    var openWebNetworkUpload: () -> Void
    var openURL: (_ url: URL) -> Void
    var showToast: (_ message: String) -> Void
    var track: (_ event: String, _ properties: [String: String]) -> Void
}

@MainActor
@Observable
final class ReferStore {
    private(set) var hub: ReferLoad<ReferHub> = .idle
    private(set) var joining: ReferLoad<JoiningGift> = .idle
    private(set) var diwali: ReferLoad<DiwaliGift> = .idle

    @ObservationIgnored let api: ReferAPI
    @ObservationIgnored let links: ReferLinks

    init(api: ReferAPI, links: ReferLinks) {
        self.api = api
        self.links = links
    }

    func loadHub() async {
        if hub.value == nil { hub = .loading }
        do { hub = .loaded(try await api.hub()) } catch { if hub.value == nil { hub = .failed } }
    }

    func loadJoining() async {
        if joining.value == nil { joining = .loading }
        do { joining = .loaded(try await api.joining()) } catch { if joining.value == nil { joining = .failed } }
    }

    func loadDiwali() async {
        if diwali.value == nil { diwali = .loading }
        do { diwali = .loaded(try await api.diwali()) } catch { if diwali.value == nil { diwali = .failed } }
    }

    // MARK: The "Your gift" pop-up (A12)

    /// Kept here, not in the pop-up, so closing it while a claim is on its way never loses the gift,
    /// and every retry reuses the same key until the server answers (C6).
    enum Ceremony: Equatable { case waiting, opening, failed, revealed(ReferClaim), refused(String) }
    private(set) var ceremonies: [ReferCampaign: Ceremony] = [:]
    @ObservationIgnored private var claimKeys: [ReferCampaign: UUID] = [:]

    func ceremony(_ campaign: ReferCampaign) -> Ceremony { ceremonies[campaign] ?? .waiting }

    /// Tapping the box.
    func openBox(_ campaign: ReferCampaign) {
        let now = ceremony(campaign)
        guard now == .waiting || now == .failed else { return }
        ceremonies[campaign] = .opening
        let key = claimKeys[campaign] ?? UUID()
        claimKeys[campaign] = key
        Task {
            do {
                let claim = try await api.claim(campaign, idempotencyKey: key)
                ceremonies[campaign] = .revealed(claim)
                showClaimed(campaign, claim)
                links.track("refer_gift_revealed", ["campaign": campaign.rawValue, "gift_id": claim.gift.id])
            } catch let error as ReferAPIError {
                claimKeys[campaign] = nil                 // refused: nothing was drawn for this key
                ceremonies[campaign] = .refused(error.message)
                links.track("refer_claim_failed", ["campaign": campaign.rawValue, "code": error.code])
            } catch {
                // No connection, a server failure, or an answer the app couldn't read. Keep the key:
                // trying again returns the same gift if the server already drew one.
                ceremonies[campaign] = .failed
                links.track("refer_claim_failed", ["campaign": campaign.rawValue, "code": "network"])
            }
        }
    }

    /// False while a claim is on its way (the pop-up stays open). Otherwise forgets the ceremony and reloads.
    @discardableResult
    func closeCeremony(_ campaign: ReferCampaign) -> Bool {
        guard ceremony(campaign) != .opening else { return false }
        ceremonies[campaign] = nil
        Task { await refresh(after: campaign) }
        return true
    }

    /// Shows "Claimed" on the page at once, before the reload lands, so Claim can't be tapped again.
    private func showClaimed(_ campaign: ReferCampaign, _ claim: ReferClaim) {
        switch campaign {
        case .joining:
            if var page = joining.value { page.claim = claim; page.canClaim = false; joining = .loaded(page) }
        case .diwali:
            if var page = diwali.value { page.claim = claim; page.canClaim = false; diwali = .loaded(page) }
        }
    }

    /// After a claim (or a refused claim), refresh the page and the hub.
    func refresh(after campaign: ReferCampaign) async {
        async let page: Void = campaign == .joining ? loadJoining() : loadDiwali()
        async let summary: Void = loadHub()
        _ = await (page, summary)
    }
}
