import SwiftUI

/// The admin-published cards on Search (Admin Dev Handoff §9) and the rows
/// under them, drawn to the "Lokips FrostGlass PhoneFormat" mock exactly
/// (user, 2026-10-11): the sizes below are mock pixels measured on the user's
/// screenshots, drawn at `Frost.u` points each (see FrostSearch.swift), in the
/// system font the mock renders in. The mock's ink, muted, blue and #EFF3F4
/// are the theme's light tokens; the sky tints are the mock's own. Dark mode
/// keeps the theme and dims the sky. A tap goes through `onTap` — SearchView
/// opens a topic's hashtag results or an article in-app.

/// The mock's literal colours.
private enum FrostColor {
    static let badgeBlue = Color(hex: 0x0284C7)
    static let badgeDark = Color(hex: 0x0C4A6E)
    static let badgeRed = Color(hex: 0xDC2626)

    /// The band under the tab bar the hero cards sit on (then fading into the page).
    static let wash = adaptive(light: UIColor(hex: 0xE0F2FE), dark: UIColor(hex: 0x0284C7, alpha: 0.18))
    static let cardBorder = adaptive(light: UIColor(hex: 0x7DD3FC), dark: UIColor(hex: 0x0284C7, alpha: 0.6))
    static let chipFill = adaptive(light: UIColor(hex: 0xE0F2FE), dark: UIColor(hex: 0x0284C7, alpha: 0.22))
    /// A card's post count and its chips' text.
    static let accent = adaptive(light: UIColor(hex: 0x0284C7), dark: UIColor(hex: 0x7DD3FC))
    /// The card's soft blue shadow; none in dark.
    static let shadow = adaptive(light: UIColor(hex: 0x0284C7, alpha: 0.10), dark: .clear)

    static func adaptive(light: UIColor, dark: UIColor) -> Color {
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? dark : light })
    }
}

private extension UIColor {
    convenience init(hex: UInt, alpha: CGFloat = 1) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }
}

extension Color {
    /// The mock's hairline (#EFF3F4) between rows and under the tabs; dark keeps the theme's border.
    static let searchHairline = Color.lokipsAdaptive(light: 0xEFF3F4, dark: 0x2F3336)
}

/// "19.2K posts on Lokips".
func postsOnLokips(_ count: Int) -> String {
    "\(CompactNumber.format(count)) \(count == 1 ? "post" : "posts") on Lokips"
}

/// The admin's `badge_color` as the mock's fills: blue #0284C7, dark #0C4A6E,
/// red #DC2626. Anything else is blue.
func heroBadgeFill(_ name: String) -> Color {
    switch name {
    case "dark": return FrostColor.badgeDark
    case "red":  return FrostColor.badgeRed
    default:     return FrostColor.badgeBlue
    }
}

/// The card's chip row: the admin's `chips` (handoff §9, the mock's "Education ·
/// Reuters"); when a card has none — admins often type only the topic,
/// "#Delhi #JantarMantar" — its hashtags stand in. De-duplicated ignoring
/// case, at most 4. (Web/Android `cardTags` put the hashtags first, then the
/// chips; the mock shows the chips alone.)
func cardTags(_ card: HeroCard) -> [String] {
    let chips = card.chips.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    let hashtags = (card.hashtag ?? "")
        .split(whereSeparator: { $0 == "," || $0.isWhitespace })
        .map { $0.drop(while: { $0 == "#" }) }
        .filter { !$0.isEmpty }
        .map { "#\($0)" }
    var seen = Set<String>()
    return (chips.isEmpty ? hashtags : chips)
        .filter { seen.insert($0.lowercased()).inserted }
        .prefix(4)
        .map { $0 }
}

/// "1 · POLITICS", "LIVE · DELHI", "THE HINDU · 3H": uppercase, 0.11em apart.
private struct Kicker: View {
    let text: String
    var px: CGFloat = 17.2
    var weight: Font.Weight = .semibold
    var color: Color = .lokipsMuted

    var body: some View {
        Text(text)
            .frost(px, weight, tracking: 0.11)
            .textCase(.uppercase)
            .foregroundStyle(color)
            .lineLimit(1)
    }
}

/// The sky wash under the tab bar that the hero cards sit on, fading into the
/// page at the last card's bottom: 20 px above the first card, 19 px between
/// cards, the cards 27 px in from each side.
struct HeroBand: View {
    let cards: [HeroCard]
    let onTap: (HeroCard) -> Void

    var body: some View {
        let u = Frost.u
        VStack(spacing: 19 * u) {
            ForEach(cards) { card in
                SearchHeroCard(card: card) { onTap(card) }
            }
        }
        .padding(.horizontal, 27 * u)
        .padding(.top, 20 * u)
        .background(LinearGradient(colors: [FrostColor.wash, .lokipsBackground], startPoint: .top, endPoint: .bottom))
    }
}

/// Badge + count, headline, hairline, chips + button — the mock's card: a
/// 20 px radius, a 2.2 px #7DD3FC border, 27 px in at the sides and 25 px at
/// the top and bottom. The whole card is the button.
struct SearchHeroCard: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        let u = Frost.u
        let shape = RoundedRectangle(cornerRadius: 20 * u, style: .continuous)
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 12 * u) {
                    HeroBadge(label: card.badgeLabel, colorName: card.badgeColor)
                    Spacer(minLength: 0)
                    if card.postCount > 0 {
                        Text(postsOnLokips(card.postCount))
                            .frost(20.45, .semibold)
                            .foregroundStyle(FrostColor.accent)
                            .lineLimit(1)
                            .fixedSize()
                    }
                }
                Text(card.headline)
                    .frost(25.2, .bold)
                    .lineSpacing(2.9 * u)
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 17.8 * u)
                Rectangle()
                    .fill(Color.searchHairline)
                    .frame(height: 1.5 * u)
                    .padding(.top, 17.6 * u)
                HStack(spacing: 12 * u) {
                    // One line of whole chips: as many as fit, in order (the
                    // rest are left out, never cut). minWidth 0 keeps a long row
                    // from widening the card.
                    let tags = cardTags(card)
                    ViewThatFits(in: .horizontal) {
                        ForEach((1...max(tags.count, 1)).reversed(), id: \.self) { n in
                            chipRow(Array(tags.prefix(n)))
                        }
                        Color.clear.frame(width: 0, height: 40 * u)
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                    if !card.ctaLabel.isEmpty {
                        Text(card.ctaLabel)
                            .frost(20.9, .bold)
                            .foregroundStyle(.white)
                            .lineLimit(1)
                            .fixedSize()
                            .padding(.horizontal, 26.5 * u)
                            .frame(height: 51 * u)
                            .background(Color.lokipsBlue, in: Capsule())
                    }
                }
                .padding(.top, 16 * u)
            }
            .padding(.horizontal, 27 * u)
            .padding(.vertical, 25 * u)
            .background(Color.lokipsSurface, in: shape)
            .overlay(shape.strokeBorder(FrostColor.cardBorder, lineWidth: 2.2 * u))
            .shadow(color: FrostColor.shadow, radius: 10 * u, x: 0, y: 6 * u)
            .contentShape(shape)
        }
        .buttonStyle(.plain)
    }

    /// 40 px #E0F2FE pills, 17.5 px in, 12 px apart; 19.2 px semibold #0284C7.
    private func chipRow(_ chips: [String]) -> some View {
        let u = Frost.u
        return HStack(spacing: 12 * u) {
            ForEach(chips, id: \.self) { chip in
                Text(chip)
                    .frost(19.2, .semibold)
                    .foregroundStyle(FrostColor.accent)
                    .lineLimit(1)
                    .fixedSize()
                    .padding(.horizontal, 17.5 * u)
                    .frame(height: 40 * u)
                    .background(FrostColor.chipFill, in: Capsule())
            }
        }
        .fixedSize()
    }
}

/// The 38 px pill top-left: a 12 px white dot 16 px in (it pulses for a "live"
/// or "breaking" card, handoff §9; still under Reduce Motion), then the label
/// 13 px after it.
private struct HeroBadge: View {
    let label: String
    let colorName: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var dim = false

    private var pulses: Bool {
        let l = label.lowercased()
        return l.contains("live") || l.contains("breaking")
    }

    var body: some View {
        let u = Frost.u
        HStack(spacing: 13 * u) {
            Circle()
                .fill(Color.white.opacity(0.7))
                .frame(width: 12 * u, height: 12 * u)
                .opacity(dim ? 0.25 : 1)
            Kicker(text: label, px: 17, weight: .bold, color: .white)
        }
        .padding(.leading, 16 * u)
        .padding(.trailing, 14.5 * u)
        .frame(height: 38 * u)
        .background(heroBadgeFill(colorName), in: Capsule())
        .onAppear {
            guard pulses, !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { dim = true }
        }
    }
}

/// "Rising in India" / "More stories": 25.2 px bold, 39 px below the cards.
struct SearchSectionHeader: View {
    let title: String

    var body: some View {
        let u = Frost.u
        Text(title)
            .frost(25.2, .bold)
            .foregroundStyle(.lokipsInk)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, 28 * u)
            .padding(.trailing, 27 * u)
            .padding(.top, 37.3 * u)
            .padding(.bottom, 12.25 * u)
    }
}

/// One shell for both lists: the text column 28 px in, an optional trailing
/// graphic 27 px from the edge, then a full-bleed 1.5 px hairline.
private struct SearchListRow<Content: View, Trailing: View>: View {
    var top: CGFloat
    var bottom: CGFloat
    let onTap: () -> Void
    @ViewBuilder let content: () -> Content
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        let u = Frost.u
        VStack(spacing: 0) {
            Button(action: onTap) {
                HStack(spacing: 12 * u) {
                    VStack(alignment: .leading, spacing: 0, content: content)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    trailing()
                }
                .padding(.leading, 28 * u)
                .padding(.trailing, 27 * u)
                .padding(.top, top * u)
                .padding(.bottom, bottom * u)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Rectangle().fill(Color.searchHairline).frame(height: 1.5 * u)
        }
    }
}

/// A "Rising in India" row: "1 · POLITICS", the tag (24.9 px bold), "N posts
/// on Lokips" (18.9 px), and its 7-day sparkline — 130.5 px apart, as the mock.
struct SearchTrendRow: View {
    let row: TrendingRow
    let onTap: () -> Void

    var body: some View {
        let u = Frost.u
        SearchListRow(top: 20.6, bottom: 17.3, onTap: onTap) {
            // The category comes from the server's categorizer; the
            // `/trending/topics` fallback has none.
            Kicker(text: "\(row.rank) · \(row.category ?? "Trending")")
            Text(row.hashtag.hasPrefix("#") ? row.hashtag : "#\(row.hashtag)")
                .frost(24.9, .bold)
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
                .padding(.top, 8.6 * u)
            Text(postsOnLokips(row.postCount))
                .frost(18.9)
                .foregroundStyle(.lokipsMuted)
                .padding(.top, 8.8 * u)
        } trailing: {
            if let spark = row.spark, spark.count > 1 {
                Sparkline(values: spark)
            }
        }
    }
}

/// A News "More stories" row: "THE HINDU · 3H", the headline (22.7 px bold),
/// the count — 126 px apart for one line, as the mock.
struct SearchFeatureRow: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        let u = Frost.u
        SearchListRow(top: 20.1, bottom: 17.8, onTap: onTap) {
            Kicker(text: card.badgeLabel)
            Text(card.headline)
                .frost(22.7, .bold)
                .lineSpacing(3 * u)
                .foregroundStyle(.lokipsInk)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .padding(.top, 7 * u)
            if card.postCount > 0 {
                Text(postsOnLokips(card.postCount))
                    .frost(18.9)
                    .foregroundStyle(.lokipsMuted)
                    .padding(.top, 7.3 * u)
            }
        } trailing: {
            EmptyView()
        }
    }
}

/// 72 × 36 px, the brand blue, a 3 px round line.
private struct Sparkline: View {
    let values: [Int]

    var body: some View {
        let u = Frost.u
        let points = sparkPoints(values, width: 72 * u, height: 36 * u, pad: 3 * u)
        Path { path in
            guard let first = points.first else { return }
            path.move(to: first)
            for p in points.dropFirst() { path.addLine(to: p) }
        }
        .stroke(Color.lokipsBlue, style: StrokeStyle(lineWidth: 3 * u, lineCap: .round, lineJoin: .round))
        .frame(width: 72 * u, height: 36 * u)
        .accessibilityHidden(true)
    }
}

/// Web `sparkPoints`' rule: scaled to the series' own min...max, rising up the
/// box; a flat series is a mid-line.
func sparkPoints(_ values: [Int], width w: CGFloat, height h: CGFloat, pad: CGFloat) -> [CGPoint] {
    guard values.count > 1, let lo = values.min(), let hi = values.max() else { return [] }
    let span = CGFloat(hi - lo)
    return values.enumerated().map { i, v in
        let x = pad + CGFloat(i) * (w - 2 * pad) / CGFloat(values.count - 1)
        let y = span == 0 ? h / 2 : h - pad - CGFloat(v - lo) * (h - 2 * pad) / span
        return CGPoint(x: x, y: y)
    }
}
