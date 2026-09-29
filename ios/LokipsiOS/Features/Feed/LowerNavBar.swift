import SwiftUI

/// The bottom navigation on the Social landing page — and only there: it lives
/// in FeedTabView's root, so pushing anything onto the feed's stack (a post, a
/// profile, Videos, Web Network) replaces it, and the other tabs never show it.
/// Home is the page you're on, so tapping it opens the sidebar instead.
struct LowerNavBar: View {
    @Environment(\.authStore) private var authStore

    var unreadMessages: Int = 0
    var openDrawer: () -> Void
    var openSearch: () -> Void
    var openVideos: () -> Void
    var openMessages: () -> Void
    var openProfile: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            item("Home", systemImage: "house.fill", active: true, hint: "Opens the menu", id: "lower-nav-home", action: openDrawer)
            item("Search", systemImage: "magnifyingglass", id: "lower-nav-search", action: openSearch)
            item("Videos", systemImage: "play.square.stack", id: "lower-nav-videos", action: openVideos)
            item("Messages", systemImage: "envelope", badge: unreadMessages, id: "lower-nav-messages", action: openMessages)
            profileItem
        }
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .background(Color.lokipsBackground.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Divider().overlay(Color.lokipsBorder) }
    }

    private func item(
        _ title: String,
        systemImage: String,
        active: Bool = false,
        badge: Int = 0,
        hint: String? = nil,
        id: String,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            label(title, active: active) {
                Image(systemName: systemImage)
                    .font(.system(size: 21, weight: active ? .semibold : .regular))
                    .frame(height: 26)
                    .overlay(alignment: .topTrailing) {
                        if badge > 0 {
                            Text(badge > 9 ? "9+" : "\(badge)")
                                .font(LokipsFont.sans(9, .bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 4).padding(.vertical, 1)
                                .background(Color.lokipsError)
                                .clipShape(Capsule())
                                .offset(x: 10, y: -4)
                        }
                    }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(badge > 0 ? "\(title), \(badge) unread" : title)
        .accessibilityHint(hint ?? "")
        .accessibilityAddTraits(active ? .isSelected : [])
        .accessibilityShowsLargeContentViewer()
        .accessibilityIdentifier(id)
    }

    private var profileItem: some View {
        Button(action: openProfile) {
            label("Profile", active: false) {
                UserAvatar(name: authStore.user?.name ?? "", imageURL: authStore.user?.avatar, size: 24)
                    .frame(height: 26)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Profile")
        .accessibilityShowsLargeContentViewer()
        .accessibilityIdentifier("lower-nav-profile")
    }

    private func label(_ title: String, active: Bool, @ViewBuilder icon: () -> some View) -> some View {
        VStack(spacing: 3) {
            icon()
            Text(title)
                .font(LokipsFont.sans(11, active ? .semibold : .regular))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(active ? Color.lokipsInk : Color.lokipsMuted)
        .padding(.top, 6)
        .padding(.bottom, 2)
        .frame(maxWidth: .infinity, minHeight: 49)
        .contentShape(Rectangle())
    }
}
