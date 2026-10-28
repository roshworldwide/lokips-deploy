import Foundation
import SwiftUI
import UIKit

/// The websites the schema's `url:` rows open.
///
/// There is no Cookie Policy URL — that row is `web` only and never shows
/// here. **Help Centre is not a website on iOS:** it is the app's own
/// `HelpCentreView`, which A6.1 says to keep, so `SettingsRootView` pushes
/// that screen instead of opening a page (recorded in `docs/settings-ios.md`).
@MainActor
enum SettingsLinks {
    static func url(for name: String) -> URL? {
        switch name {
        case "terms": return URL(string: LegalLinks.terms)
        case "privacy_policy": return URL(string: LegalLinks.privacy)
        case "community_guidelines": return URL(string: LegalLinks.guidelines)
        default: return nil
        }
    }

    /// C11: anything the **server** hands back (apply, manage, invoice and
    /// export links) opens only over `https`. A `javascript:` or `file:`
    /// URL in a settings response would otherwise be a way into the app.
    static func safe(_ raw: String?) -> URL? {
        guard let raw, let url = URL(string: raw), url.scheme?.lowercased() == "https" else { return nil }
        return url
    }

    /// The Grievance Officer's address, which opens as mail and nothing else.
    static func mail(_ raw: String?) -> URL? {
        guard let raw, !raw.isEmpty else { return nil }
        if let url = URL(string: raw), url.scheme?.lowercased() == "mailto" { return url }
        guard raw.contains("@"), !raw.contains(" "),
              let encoded = raw.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) else { return nil }
        return URL(string: "mailto:\(encoded)")
    }

    static func open(_ url: URL) {
        InAppBrowser.present(url, tint: SettingsTheme.accentUIColor, closeButton: true,
                             openExternallyIfUnavailable: true)
    }

    /// A link that must leave the app: mail, and the data export's signed
    /// link, which has to work outside a logged-in web view.
    static func openExternally(_ url: URL) { UIApplication.shared.open(url) }
}

/// A6.22. Each action runs, then puts its result in `store.notice`.
@MainActor
enum SettingsActions {

    static func run(_ row: SettingsRow, store: SettingsStore) async {
        switch row.action {
        case "remove_past_locations": await removePastLocations(store)
        case "reset_not_interested": await resetNotInterested(store)
        case "remove_contacts": await removeContacts(store)
        case "open_os_notification_settings": openSystemSettings()
        default: break
        }
    }

    private static func removePastLocations(_ store: SettingsStore) async {
        do {
            let started = try await store.api.removePastLocations()
            // C11: every 2 seconds, for at most 2 minutes.
            for _ in 0..<60 {
                try? await Task.sleep(for: .seconds(2))
                guard let state = try? await store.api.job(started.jobId) else { continue }
                if state.status == "done" {
                    let n = state.count ?? 0
                    store.show(notice: n == 0
                               ? "None of your posts had a location."
                               : "Location removed from \(n) posts.")
                    return
                }
                if state.status == "failed" {
                    store.show(notice: "Couldn't save. Try again.")
                    return
                }
            }
            store.show(notice: "We'll finish this in the background.")
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }

    private static func resetNotInterested(_ store: SettingsStore) async {
        do {
            try await store.api.resetNotInterested()
            store.show(notice: "Your choices were reset.")
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }

    /// Also turns `ai.contacts_sync` off, which the server does as part of
    /// the delete (C11); the fresh answer carries it back.
    private static func removeContacts(_ store: SettingsStore) async {
        do {
            try await store.api.removeContacts()
            await store.refreshSummaries()
            store.show(notice: "Your contacts were removed.")
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }

    private static func openSystemSettings() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }
}
