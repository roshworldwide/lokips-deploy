import SwiftUI

/// B10. The one place the flag is read: `settings_v2` on gives the new
/// Settings & Privacy, off gives today's tabbed screen, unchanged.
///
/// The side menu, the profile's Blocked shortcut and the notifications
/// screen all go through `MoreRoute.settings(section:)` as they always
/// have — none of them knows which screen it gets.
struct SettingsEntryView: View {
    var path: Binding<NavigationPath>?
    var initialSection: String?

    var body: some View {
        // `&&` short-circuits, so a build with the flag off never touches
        // the store and never parses the schema.
        if SettingsFeatureFlags.isOn, !SettingsStore.shared.serverMissing {
            SettingsRootView(initialSection: initialSection)
                .environment(SettingsStore.shared)
        } else {
            // A3.4: either the flag is off, or `GET /me/settings` answered
            // 404/501 and this build is ahead of its backend. Reading
            // `serverMissing` here is what swaps the screen — it **replaces**
            // the new root rather than pushing today's screen on top of it,
            // so there is never one stacked over the other, and nobody sees
            // an empty page because the endpoint isn't there yet.
            SettingsView(path: path, initialSection: initialSection)
        }
    }
}
