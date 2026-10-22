import SwiftUI

/// The bottom navigation on the Social landing page, the Messages inbox and
/// Drops — the root screens its items lead to. Each mounts it on its stack's
/// root, so pushing anything (a chat, a post, a profile, Videos) replaces it.
/// Home · Videos · Drops · Messages · Profile, Drops in the middle, the page
/// you're on (`page`) current. On Social, Home is the page you're on, so
/// tapping it opens the sidebar instead. Search is the feed header's
/// magnifying glass (it left the bar for Drops, 2026-10-22, the user's choice).
///
/// The bar from before Opinions (2026-09-30), restored when Opinions was
/// taken out of the app (2026-10-22): system icons, the app's font, the
/// current item in ink and the others muted. Videos keeps the app's NavVideos
/// play circle; Drops is the feature's own drop-in-a-ring icon (NavDrops).
struct LowerNavBar: View {
    @Environment(\.authStore) private var authStore

    /// The root screens that show the bar.
    enum Page { case home, drops, messages }

    var page: Page = .home
    var unreadMessages: Int = 0
    /// Home: the sidebar on Social, Social everywhere else.
    var openHome: () -> Void
    var openVideos: () -> Void
    var openDrops: () -> Void
    var openMessages: () -> Void
    var openProfile: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            item("Home", systemImage: "house.fill", active: page == .home,
                 hint: page == .home ? "Opens the menu" : nil, id: "lower-nav-home", action: openHome)
            // The app's own Videos icon (the play circle the sidebar's Clips
            // row and Search's Clips tab use), kept when this bar came back.
            item("Videos", asset: "NavVideos", id: "lower-nav-videos", action: openVideos)
            item("Drops", asset: "NavDrops", active: page == .drops, id: "lower-nav-drops", action: openDrops)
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
        systemImage: String? = nil,
        asset: String? = nil,
        active: Bool = false,
        badge: Int = 0,
        hint: String? = nil,
        id: String,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            label(title, active: active) {
                icon(systemImage: systemImage, asset: asset, active: active)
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

    /// A system symbol, or an icon from the asset catalog (drawn on a 24 pt
    /// grid as a template, so it takes the item's tint).
    @ViewBuilder
    private func icon(systemImage: String?, asset: String?, active: Bool) -> some View {
        if let asset {
            Image(asset)
                .renderingMode(.template)
                .resizable()
                .frame(width: 24, height: 24)
        } else if let systemImage {
            Image(systemName: systemImage)
                .font(.system(size: 21, weight: active ? .semibold : .regular))
        }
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
