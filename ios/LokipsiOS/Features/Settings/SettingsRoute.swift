import SwiftUI

/// B6. One destination type for the whole settings tree, so every page,
/// choice page and screen is reachable from a schema `to:` string.
enum SettingsRoute: Hashable {
    /// A schema page, optionally scrolled to and flashing one row (A4).
    case page(String, highlight: String? = nil)
    /// A choice page, by its row's id. `from` is `page`, or `checkup` inside
    /// the Privacy Checkup, and rides along into `setting_changed` (D1).
    case choice(String, from: String = "page")
    /// One of the A6 screens, by its schema name (`sessions`, `two_step`).
    case screen(String)

    init?(to: String?) {
        guard let to else { return nil }
        if to.hasPrefix("page:") { self = .page(String(to.dropFirst(5))) }
        else if to.hasPrefix("screen:") { self = .screen(String(to.dropFirst(7))) }
        else { return nil }
    }

    /// What `settings_page_viewed` reports (D1).
    var analyticsId: String {
        switch self {
        case .page(let id, _): return id
        case .choice(let id, _): return "choice:\(id)"
        case .screen(let name): return "screen:\(name)"
        }
    }
}

/// The five people lists share one screen (A6.10).
enum PeopleListKind: String, CaseIterable, Hashable, Sendable {
    case closeFriends = "close_friends"
    case dropsHidden = "drops_hidden"
    case blocked
    case muted
    case restricted

    /// The `screen:` name in the schema.
    init?(screen: String) {
        switch screen {
        case "list_close_friends": self = .closeFriends
        case "list_drops_hidden": self = .dropsHidden
        case "list_blocked": self = .blocked
        case "list_muted": self = .muted
        case "list_restricted": self = .restricted
        default: return nil
        }
    }

    var title: String {
        switch self {
        case .closeFriends: return "Close friends"
        case .dropsHidden: return "Hide your drops from"
        case .blocked: return "Blocked accounts"
        case .muted: return "Muted accounts"
        case .restricted: return "Restricted accounts"
        }
    }

    /// A6.10. Blocking still happens on profiles, so the blocked list has no
    /// Add people button.
    var canAdd: Bool { self != .blocked }

    var actionTitle: String {
        switch self {
        case .closeFriends, .dropsHidden: return "Remove"
        case .blocked: return "Unblock"
        case .muted: return "Unmute"
        case .restricted: return "Unrestrict"
        }
    }

    var emptyText: String {
        switch self {
        case .closeFriends: return "Add people to share drops with only them."
        case .dropsHidden: return "People you add here won't see your drops."
        case .muted: return "You haven't muted anyone."
        case .restricted: return "You haven't restricted anyone."
        // Today's empty text, kept word for word (A6.10).
        case .blocked: return "No blocked accounts."
        }
    }

    /// The summary that feeds the row's count (A2.3).
    var summaryKey: String { rawValue }
}
