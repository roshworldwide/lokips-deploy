import SwiftUI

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
