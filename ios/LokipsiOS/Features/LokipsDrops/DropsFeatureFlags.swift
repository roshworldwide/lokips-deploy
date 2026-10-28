import Foundation

/// D3 of `Lokips_Mentions_Previews_Ring_iOS.md`.
///
/// There is no remote flag service in the app, so each flag reads a
/// `UserDefaults` key a staff build can flip, falling back to `defaultOn`.
/// These three ship **off**: they need server routes that don't exist yet
/// (`docs/drops-mentions-backend-todo.md`).
///
/// A flag only gates what this account can *do*. Received data always
/// renders: a `drop_mention` card always shows, and mention stickers always
/// draw in the viewer, whatever these say.
enum DropsFeatureFlags {

    enum Flag: String, CaseIterable {
        /// The mention tool in the composer.
        case mentions = "drops_mentions_v1"
        /// "Add to your drop" and the reshare composer.
        case reshare = "drops_reshare_v1"
        /// The ring on the profile header's avatar and its sheet.
        case profileRing = "profile_drop_ring_v1"
        /// The **Report drop** row in the viewer's options sheet. Off until
        /// the server has `POST /drops/{id}/reports` — the rest of that
        /// sheet needs nothing and ships unflagged.
        case report = "drops_report_v1"

        var defaultOn: Bool { false }
    }

    static func isOn(_ flag: Flag) -> Bool {
        (UserDefaults.standard.object(forKey: flag.rawValue) as? Bool) ?? flag.defaultOn
    }

    static func set(_ flag: Flag, _ on: Bool) {
        UserDefaults.standard.set(on, forKey: flag.rawValue)
    }

    static var mentions: Bool { isOn(.mentions) }
    static var reshare: Bool { isOn(.reshare) }
    static var profileRing: Bool { isOn(.profileRing) }
    static var report: Bool { isOn(.report) }
}
