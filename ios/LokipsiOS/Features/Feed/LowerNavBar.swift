import SwiftUI

/// The bottom navigation on the Social landing page, the Messages inbox and
/// the Opinions home (Blank 70), and Search — the root screens its items lead
/// to. Each mounts it on its stack's root, so pushing anything (a chat, a
/// thread, a post, a profile, Videos) replaces it. Home · Videos · Opinions ·
/// Messages, the page you're on (`page`) current. On Social, Home is the page
/// you're on, so tapping it opens the sidebar instead; Search (the header's
/// magnifying glass) is part of Home, so Home shows current there too and
/// takes you to Social. Profile is in the sidebar.
///
/// Drawn to the FrostGlass mock (user, 2026-10-11, "Videos" included): 3 px
/// line icons in a 37 px box — a house, a ring with a solid play triangle,
/// an up and a down arrow, a square speech bubble — over a 17 px semibold
/// label, the page you're on in the brand blue and the others muted, spread
/// with equal space around each item, under a 1.5 px hairline. Sizes are mock
/// pixels at `Frost.u` points each, as on Search.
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

    /// The current item's colour: the mock's blue.
    static let activeTint = Color.lokipsBlue

    var body: some View {
        let u = Frost.u
        SpaceAroundLayout {
            item("Home", glyph: .home, active: page == .home || page == .search,
                 hint: page == .home ? "Opens the menu" : nil, id: "lower-nav-home", action: openHome)
            item("Videos", glyph: .videos, id: "lower-nav-videos", action: openVideos)
            item("Opinions", glyph: .opinions, active: page == .opinions, id: "lower-nav-opinions", action: openOpinions)
            item("Messages", glyph: .messages, active: page == .messages, badge: unreadMessages,
                 id: "lower-nav-messages", action: openMessages)
        }
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
        .background(Color.lokipsBackground.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(Color.searchHairline).frame(height: 1.5 * u) }
    }

    private func item(
        _ title: String,
        glyph: NavGlyph.Kind,
        active: Bool = false,
        badge: Int = 0,
        hint: String? = nil,
        id: String,
        action: @escaping () -> Void
    ) -> some View {
        let u = Frost.u
        return Button(action: action) {
            VStack(spacing: 0) {
                NavGlyph(kind: glyph)
                    .frame(width: 37 * u, height: 37 * u)
                    .overlay(alignment: .topTrailing) {
                        if badge > 0 {
                            Text(badge > 9 ? "9+" : "\(badge)")
                                .font(.system(size: 15 * u, weight: .bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 6 * u).padding(.vertical, 1.5 * u)
                                .background(Color.lokipsError, in: Capsule())
                                .offset(x: 14 * u, y: -6 * u)
                        }
                    }
                Text(title)
                    .frost(17, .semibold)
                    .lineLimit(1)
                    .padding(.top, 9.8 * u)
            }
            .foregroundStyle(active ? Self.activeTint : Color.lokipsMuted)
            .padding(.top, 23.5 * u)
            .padding(.bottom, 8 * u)
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(badge > 0 ? "\(title), \(badge) unread" : title)
        .accessibilityHint(hint ?? "")
        .accessibilityAddTraits(active ? .isSelected : [])
        .accessibilityShowsLargeContentViewer()
        .accessibilityIdentifier(id)
    }
}

/// CSS `justify-content: space-around`, as the mock's bar: each item as wide as
/// it is plus an equal share of what's left, so the items keep the mock's
/// spacing and every item's whole share of the bar is its tap target.
private struct SpaceAroundLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let sizes = subviews.map { $0.sizeThatFits(.unspecified) }
        return CGSize(width: proposal.width ?? sizes.reduce(0) { $0 + $1.width },
                      height: sizes.map(\.height).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let widths = subviews.map { $0.sizeThatFits(.unspecified).width }
        let extra = max(0, bounds.width - widths.reduce(0, +)) / CGFloat(max(subviews.count, 1))
        var x = bounds.minX
        for (subview, width) in zip(subviews, widths) {
            subview.place(at: CGPoint(x: x, y: bounds.minY), anchor: .topLeading,
                          proposal: ProposedViewSize(width: width + extra, height: bounds.height))
            x += width + extra
        }
    }
}

/// The mock's four bar icons, drawn: 3 px lines in a 37 px box (mock pixels,
/// measured off the screenshot, from the box's centre).
struct NavGlyph: View {
    enum Kind { case home, videos, opinions, messages }
    let kind: Kind

    var body: some View {
        let u = Frost.u
        Canvas { context, size in
            let c = CGPoint(x: size.width / 2, y: size.height / 2)
            func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: c.x + x * u, y: c.y + y * u) }
            let line = StrokeStyle(lineWidth: 3 * u, lineCap: .butt, lineJoin: .miter)
            let ink = GraphicsContext.Shading.foreground
            switch kind {
            case .home:
                // A roof whose eaves stand past the walls, and the walls; no door.
                var roof = Path()
                roof.move(to: p(-16, -0.5)); roof.addLine(to: p(0, -15.5)); roof.addLine(to: p(16, -0.5))
                var walls = Path()
                walls.move(to: p(-13.2, -0.5)); walls.addLine(to: p(-13.2, 14))
                walls.addLine(to: p(13.2, 14)); walls.addLine(to: p(13.2, -0.5))
                context.stroke(roof, with: ink, style: line)
                context.stroke(walls, with: ink, style: line)
            case .videos:
                context.stroke(Path(ellipseIn: CGRect(x: c.x - 17 * u, y: c.y - 17 * u, width: 34 * u, height: 34 * u)),
                               with: ink, style: line)
                var play = Path()
                play.move(to: p(-5.5, -9)); play.addLine(to: p(10, 0)); play.addLine(to: p(-5.5, 9)); play.closeSubpath()
                context.fill(play, with: ink)
            case .opinions:
                // ↑ on the left, ↓ on the right: 3 px shafts, solid heads.
                var shafts = Path()
                shafts.move(to: p(-7.5, 13.3)); shafts.addLine(to: p(-7.5, -5))
                shafts.move(to: p(6.5, -13.3)); shafts.addLine(to: p(6.5, 5))
                context.stroke(shafts, with: ink, style: line)
                var heads = Path()
                heads.move(to: p(-7.5, -13.3)); heads.addLine(to: p(-12.7, -4.5)); heads.addLine(to: p(-2.3, -4.5)); heads.closeSubpath()
                heads.move(to: p(6.5, 13.3)); heads.addLine(to: p(1.3, 4.5)); heads.addLine(to: p(11.7, 4.5)); heads.closeSubpath()
                context.fill(heads, with: ink)
            case .messages:
                // A square bubble, its tail down from the bottom-left corner.
                var bubble = Path()
                bubble.move(to: p(-6.5, 4)); bubble.addLine(to: p(13.5, 4)); bubble.addLine(to: p(13.5, -13.3))
                bubble.addLine(to: p(-13, -13.3)); bubble.addLine(to: p(-13, 13.7)); bubble.closeSubpath()
                context.stroke(bubble, with: ink, style: line)
            }
        }
        .accessibilityHidden(true)
    }
}
