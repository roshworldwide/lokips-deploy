import SwiftUI

/// The signed-in user's profile picture used as the left-top "open navigation"
/// button (replaces the old hamburger icon) — port of Android
/// `ui/components/DrawerAvatar.kt`.
///
/// Reads the current user from the environment `AuthStore`, so any screen's top
/// bar can show the avatar without threading the user through parameters. The
/// default tap broadcasts `.lokipsOpenDrawer` (MainTabView opens the drawer);
/// pass `action` when the caller wires the drawer directly.
struct DrawerAvatar: View {
    @Environment(\.authStore) private var authStore

    var size: CGFloat = 30
    var action: (() -> Void)? = nil

    var body: some View {
        Button {
            if let action {
                action()
            } else {
                NotificationCenter.default.post(name: .lokipsOpenDrawer, object: nil)
            }
        } label: {
            UserAvatar(name: authStore.user?.name ?? "",
                       imageURL: authStore.user?.avatar,
                       size: size)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Open navigation")
    }
}
