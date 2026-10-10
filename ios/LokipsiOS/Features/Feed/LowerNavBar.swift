import SwiftUI

/// The bottom navigation on the Social landing page, the Messages inbox and
/// the Opinions home (Blank 70), and Search (the FrostGlass mock, 2026-10-11)
/// — the root screens its items lead to. Each mounts it on its stack's root,
/// so pushing anything (a chat, a thread, a post, a profile, Clips) replaces
/// it. Home · Clips · Opinions · Messages, the page you're on (`page`)
/// current. On Social, Home is the page you're on, so tapping it opens the
/// sidebar instead; Search (the header's magnifying glass) is part of Home, so
/// Home shows current there too and takes you to Social. Profile is in the
/// sidebar.
///
/// Drawn to the client's nav bar design (screenshot, 2026-10-02): outline
/// icons 24 pt with a 1.75 stroke (Lucide's house, circle-play and
/// message-square, and a ring with an up and a down arrow — the NavHome,
/// NavVideos, NavMessages and NavOpinions assets), the page you're on in the
/// design's blue and the others in ink, 10 pt system-font labels.
struct LowerNavBar: View {
    /// The root screens that show the bar.
    enum Page { case home, search, opinions, messages }

    var page: Page = .home
    var unreadMessages: Int = 0
    /// Home: the sidebar on Social, Social everywhere else.
    var openHome: () -> Void
    var openVideos: () -> Void
    var openOpinions: () -> Void
    var openMessages: () -> Void

    /// The design's blue for the current item, lightened for dark mode.
    static let activeTint = Color.lokipsAdaptive(light: 0x4065B3, dark: 0x749DEF)

    var body: some View {
        HStack(spacing: 0) {
            item("Home", icon: "NavHome", active: page == .home || page == .search, hint: page == .home ? "Opens the menu" : nil,
                 id: "lower-nav-home", action: openHome)
            item("Clips", icon: "NavVideos", id: "lower-nav-videos", action: openVideos)
            item("Opinions", icon: "NavOpinions", active: page == .opinions, id: "lower-nav-opinions", action: openOpinions)
            item("Messages", icon: "NavMessages", active: page == .messages, badge: unreadMessages,
                 id: "lower-nav-messages", action: openMessages)
        }
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .background(Color.lokipsBackground.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Divider().overlay(Color.lokipsBorder) }
    }

    private func item(
        _ title: String,
        icon: String,
        active: Bool = false,
        badge: Int = 0,
        hint: String? = nil,
        id: String,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            label(title, active: active) {
                Image(icon)
                    .renderingMode(.template)
                    .resizable()
                    .frame(width: 24, height: 24)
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

    private func label(_ title: String, active: Bool, @ViewBuilder icon: () -> some View) -> some View {
        VStack(spacing: 3.2) {
            icon()
            Text(title)
                .font(.system(size: 10))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(active ? Self.activeTint : Color.lokipsInk)
        .padding(.top, 7.5)
        .padding(.bottom, 3)
        .frame(maxWidth: .infinity, minHeight: 49)
        .contentShape(Rectangle())
    }
}
