import SwiftUI

/// The admin-published cards on Search (Admin Dev Handoff §9) and the rows
/// under them, drawn to the handoff's "Lokips FrostGlass PhoneFormat" mock in
/// light mode (user, 2026-10-11 — the same call web and Android took on
/// 2026-10-10, reversing "follow the app's look" for these sections). Same
/// numbers as web `SearchHeroCards.tsx` and Android `HeroCards.kt`. The mock's
/// ink, muted, blue and #EFF3F4 already are the theme's light tokens; the sky
/// tints below are the mock's own. Dark mode keeps the theme and dims the sky
/// (Android's values). A tap goes through `onTap` — SearchView opens a topic's
/// hashtag results or an article in-app.

/// The mock's literal colours.
private enum Frost {
    static let badgeBlue = Color(hex: 0x0284C7)
    static let badgeDark = Color(hex: 0x0C4A6E)
    static let badgeRed = Color(hex: 0xDC2626)

    /// The band under the tab bar the hero cards sit on (then fading into the page).
    static let wash = adaptive(light: UIColor(hex: 0xE0F2FE), dark: UIColor(hex: 0x0284C7, alpha: 0.18))
    static let cardBorder = adaptive(light: UIColor(hex: 0x7DD3FC), dark: UIColor(hex: 0x0284C7, alpha: 0.6))
    static let chipFill = adaptive(light: UIColor(hex: 0xE0F2FE), dark: UIColor(hex: 0x0284C7, alpha: 0.22))
    /// A card's post count and its chips' text.
    static let accent = adaptive(light: UIColor(hex: 0x0284C7), dark: UIColor(hex: 0x7DD3FC))
    /// CSS `0 4px 14px rgba(2,132,199,.10)`; none in dark.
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
    case "dark": return Frost.badgeDark
    case "red":  return Frost.badgeRed
    default:     return Frost.badgeBlue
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

/// Text set like the mock's CSS: at least its line box (`lineHeight`), so a
/// line sits where the mock's does; larger text sizes still grow.
private extension View {
    func cssLine(_ lineHeight: CGFloat) -> some View {
        frame(minHeight: lineHeight)
    }
}

/// "1 · POLITICS", "LIVE · DELHI", "THE HINDU · 3H": 12pt, uppercase, 0.1em tracking.
private struct Kicker: View {
    let text: String
    var weight: Font.Weight = .semibold
    var color: Color = .lokipsMuted

    var body: some View {
        Text(text)
            .font(LokipsFont.sans(12, weight))
            .textCase(.uppercase)
            .tracking(1.2)
            .foregroundStyle(color)
            .lineLimit(1)
            .cssLine(16)
    }
}

/// The sky wash under the tab bar that the hero cards sit on, fading into the page.
struct HeroBand: View {
    let cards: [HeroCard]
    let onTap: (HeroCard) -> Void

    var body: some View {
        VStack(spacing: 12) {
            ForEach(cards) { card in
                SearchHeroCard(card: card) { onTap(card) }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, 16)
        .background(LinearGradient(colors: [Frost.wash, .lokipsBackground], startPoint: .top, endPoint: .bottom))
    }
}

/// Badge + count, headline, hairline, chips + CTA. The whole card is the button.
struct SearchHeroCard: View {
    let card: HeroCard
    let onTap: () -> Void

    private let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)

    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 12) {
                    HeroBadge(label: card.badgeLabel, colorName: card.badgeColor)
                    Spacer(minLength: 0)
                    if card.postCount > 0 {
                        Text(postsOnLokips(card.postCount))
                            .font(LokipsFont.sans(14, .semibold))
                            .foregroundStyle(Frost.accent)
                            .lineLimit(1)
                            .fixedSize()
                    }
                }
                Text(card.headline)
                    .font(LokipsFont.sans(18, .bold))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 11)
                Rectangle()
                    .fill(Color.searchHairline)
                    .frame(height: 1)
                    .padding(.top, 11)
                HStack(spacing: 8) {
                    // One line of whole chips: as many as fit, in order (web hides
                    // the ones that would wrap). minWidth 0 keeps a long row from
                    // widening the card.
                    let tags = cardTags(card)
                    ViewThatFits(in: .horizontal) {
                        ForEach((1...max(tags.count, 1)).reversed(), id: \.self) { n in
                            chipRow(Array(tags.prefix(n)))
                        }
                        Color.clear.frame(width: 0, height: 24)
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                    if !card.ctaLabel.isEmpty {
                        Text(card.ctaLabel)
                            .font(LokipsFont.sans(15, .bold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                            .fixedSize()
                            .padding(.horizontal, 16)
                            .frame(height: 34)
                            .background(Color.lokipsBlue, in: Capsule())
                    }
                }
                .padding(.top, 11)
            }
            // CSS: 16 x 14 padding inside a 1.5pt border.
            .padding(.horizontal, 17.5)
            .padding(.vertical, 15.5)
            .background(Color.lokipsSurface, in: shape)
            .overlay(shape.strokeBorder(Frost.cardBorder, lineWidth: 1.5))
            .shadow(color: Frost.shadow, radius: 7, x: 0, y: 4)
            .contentShape(shape)
        }
        .buttonStyle(.plain)
    }

    private func chipRow(_ chips: [String]) -> some View {
        HStack(spacing: 8) {
            ForEach(chips, id: \.self) { chip in
                Text(chip)
                    .font(LokipsFont.sans(14, .semibold))
                    .foregroundStyle(Frost.accent)
                    .lineLimit(1)
                    .fixedSize()
                    .padding(.horizontal, 11)
                    .frame(height: 24)
                    .background(Frost.chipFill, in: Capsule())
            }
        }
        .fixedSize()
    }
}

/// The filled pill top-left, after a white dot that pulses only for a "live"
/// or "breaking" card (handoff §9; still under Reduce Motion).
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
        HStack(spacing: 6) {
            Circle()
                .fill(Color.white.opacity(0.7))
                .frame(width: 8, height: 8)
                .opacity(dim ? 0.25 : 1)
            Kicker(text: label, weight: .bold, color: .white)
        }
        .padding(.horizontal, 12)
        .frame(height: 24)
        .background(heroBadgeFill(colorName), in: Capsule())
        .onAppear {
            guard pulses, !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { dim = true }
        }
    }
}

/// "Rising in India" / "More stories".
struct SearchSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(LokipsFont.sans(19, .bold))
            .foregroundStyle(.lokipsInk)
            .cssLine(24)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 6)
    }
}

/// One shell for both lists: the text column, an optional trailing graphic,
/// and a full-bleed hairline under it.
private struct SearchListRow<Content: View, Trailing: View>: View {
    let onTap: () -> Void
    @ViewBuilder let content: () -> Content
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        VStack(spacing: 0) {
            Button(action: onTap) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 0, content: content)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    trailing()
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Rectangle().fill(Color.searchHairline).frame(height: 1)
        }
    }
}

/// A "Rising in India" row: rank · category, hashtag, count, and its 7-day sparkline.
struct SearchTrendRow: View {
    let row: TrendingRow
    let onTap: () -> Void

    var body: some View {
        SearchListRow(onTap: onTap) {
            // The category comes from the server's categorizer; the
            // `/trending/topics` fallback has none.
            Kicker(text: "\(row.rank) · \(row.category ?? "Trending")")
            Text(row.hashtag.hasPrefix("#") ? row.hashtag : "#\(row.hashtag)")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
                .cssLine(24)
                .padding(.top, 2)
            Text(postsOnLokips(row.postCount))
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .cssLine(18)
                .padding(.top, 1)
        } trailing: {
            if let spark = row.spark, spark.count > 1 {
                Sparkline(values: spark)
            }
        }
    }
}

/// A News "More stories" row: source · time, headline, count. Always an article.
struct SearchFeatureRow: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        SearchListRow(onTap: onTap) {
            Kicker(text: card.badgeLabel)
            Text(card.headline)
                .font(LokipsFont.sans(17, .semibold))
                .foregroundStyle(.lokipsInk)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .padding(.top, 2)
            if card.postCount > 0 {
                Text(postsOnLokips(card.postCount))
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
                    .cssLine(18)
                    .padding(.top, 1)
            }
        } trailing: {
            EmptyView()
        }
    }
}

/// 48 x 24, the brand blue, 2pt round line.
private struct Sparkline: View {
    let values: [Int]

    var body: some View {
        let points = sparkPoints(values, width: 48, height: 24, pad: 2)
        Path { path in
            guard let first = points.first else { return }
            path.move(to: first)
            for p in points.dropFirst() { path.addLine(to: p) }
        }
        .stroke(Color.lokipsBlue, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        .frame(width: 48, height: 24)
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
