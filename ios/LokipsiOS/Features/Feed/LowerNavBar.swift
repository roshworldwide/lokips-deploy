import SwiftUI

/// The bottom navigation on the Social landing page and the Messages inbox —
/// the root screens its items lead to. Each mounts it on its stack's root, so
/// pushing anything (a chat, a post, a profile, Videos) replaces it.
/// Home · Search · Videos · Messages · Profile, the page you're on (`page`)
/// current. On Social, Home is the page you're on, so tapping it opens the
/// sidebar instead.
///
/// The bar from before Opinions (2026-09-30), restored when Opinions was
/// taken out of the app (2026-10-22, the user's choice): system icons, the
/// app's font, the current item in ink and the others muted.
struct LowerNavBar: View {
    @Environment(\.authStore) private var authStore

    /// The root screens that show the bar.
    enum Page { case home, messages }

    var page: Page = .home
    var unreadMessages: Int = 0
    /// Home: the sidebar on Social, Social everywhere else.
    var openHome: () -> Void
    var openSearch: () -> Void
    var openVideos: () -> Void
    var openMessages: () -> Void
    var openProfile: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            item("Home", systemImage: "house.fill", active: page == .home,
                 hint: page == .home ? "Opens the menu" : nil, id: "lower-nav-home", action: openHome)
            item("Search", systemImage: "magnifyingglass", id: "lower-nav-search", action: openSearch)
            item("Videos", systemImage: "play.square.stack", id: "lower-nav-videos", action: openVideos)
            item("Messages", systemImage: "envelope", active: page == .messages, badge: unreadMessages,
                 id: "lower-nav-messages", action: openMessages)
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
