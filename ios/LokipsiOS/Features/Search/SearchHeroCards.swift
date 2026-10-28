// Design locked: matches the App Store build and Android. See
// docs/design/search-trending-news.md. Don't restyle without approval from Bapu.

import SwiftUI

/// The admin-published cards on Search (Admin Dev Handoff, step 7): the
/// Trending hero, the News heroes, and the rows under them.
///
/// **Drawn to the handoff's "Lokips FrostGlass PhoneFormat" mock, not to the
/// app's own look.** That is deliberate and it is the second time it has
/// been decided: Android made the same call on 2026-10-10, reversing an
/// earlier "follow the app's look" reading, and this file had kept the app
/// look until 2026-10-25. The numbers below are Android's
/// `ui/feature/search/HeroCards.kt` and web's `SearchHeroCards.tsx`, value
/// for value, so the three clients draw one design.

// MARK: - The mock's own palette

/// The sky tints belong to the mock, not to the app's palette — they exist
/// nowhere else in Lokips. Dark mode keeps the app's surfaces and dims the
/// sky rather than inventing a second set.
enum SearchFrost {
    static let badgeBlue = Color(hex: 0x0284C7)
    static let badgeDark = Color(hex: 0x0C4A6E)
    static let badgeRed = Color(hex: 0xDC2626)
    static let sky = Color(hex: 0x7DD3FC)
    static let skyWash = Color(hex: 0xE0F2FE)

    static let cardRadius: CGFloat = 18

    /// The mock's hairline: #EFF3F4 in light, the app's border in dark.
    static let hairline = Color.lokipsAdaptive(light: 0xEFF3F4, dark: 0x2F3336)
}

/// "19.2K posts on Lokips".
func postsOnLokips(_ count: Int) -> String {
    "\(CompactNumber.format(count)) \(count == 1 ? "post" : "posts") on Lokips"
}

/// The admin's `badge_color`. Anything unknown is blue.
func heroBadgeFill(_ name: String) -> Color {
    switch name {
    case "dark": return SearchFrost.badgeDark
    case "red":  return SearchFrost.badgeRed
    default:     return SearchFrost.badgeBlue
    }
}

/// A card's chips: **its hashtag first**, then the admin's extra chips,
/// de-duplicated ignoring case, at most four. Admins routinely put
/// "#Delhi #JantarMantar" in the hashtag and leave `chips` empty, so a card
/// that showed `chips` alone showed nothing. The same rule as web's
/// `cardTags` and Android's.
func cardTags(_ card: HeroCard) -> [String] {
    let hashtags: [String] = (card.hashtag ?? "")
        .split(whereSeparator: { $0 == " " || $0 == "," || $0 == "\n" })
        .map { String("#" + $0.drop(while: { $0 == "#" })) }
        .filter { $0.count > 1 }
    var seen: Set<String> = []
    let all: [String] = (hashtags + card.chips)
        .map { $0.trimmingCharacters(in: .whitespaces) }
        .filter { !$0.isEmpty && seen.insert($0.lowercased()).inserted }
    return Array(all.prefix(4))
}

// MARK: - The band and the card

/// The sky wash the hero cards sit on, fading into the page.
struct SearchHeroBand: View {
    let cards: [HeroCard]
    let onTap: (HeroCard) -> Void

    @Environment(\.colorScheme) private var colorScheme

    private var wash: Color {
        colorScheme == .dark ? SearchFrost.badgeBlue.opacity(0.18) : SearchFrost.skyWash
    }

    var body: some View {
        VStack(spacing: 12) {
            ForEach(cards) { card in
                SearchHeroCard(card: card) { onTap(card) }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, 16)
        .background(
            LinearGradient(colors: [wash, Color.lokipsBackground],
                           startPoint: .top, endPoint: .bottom)
        )
    }
}

/// Badge and count, headline, hairline, chips and the call to action. The
/// whole card and the button do the same thing.
struct SearchHeroCard: View {
    let card: HeroCard
    let onTap: () -> Void

    @Environment(\.colorScheme) private var colorScheme

    private var isDark: Bool { colorScheme == .dark }
    private var accent: Color { isDark ? SearchFrost.sky : SearchFrost.badgeBlue }
    private var border: Color { isDark ? SearchFrost.badgeBlue.opacity(0.6) : SearchFrost.sky }
    private var chipFill: Color {
        isDark ? SearchFrost.badgeBlue.opacity(0.22) : SearchFrost.skyWash
    }

    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 12) {
                    SearchHeroBadge(label: card.badgeLabel, colorName: card.badgeColor)
                    Spacer(minLength: 0)
                    if card.postCount > 0 {
                        Text(postsOnLokips(card.postCount))
                            .font(LokipsFont.sans(14, .semibold))
                            .foregroundStyle(accent)
                            .lineLimit(1)
                    }
                }
                Text(card.headline)
                    .font(LokipsFont.sans(18, .bold))
                    .foregroundStyle(.lokipsInk)
                    .lineSpacing(3.6)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 11)
                Rectangle()
                    .fill(SearchFrost.hairline)
                    .frame(height: 1)
                    .padding(.top, 11)
                HStack(spacing: 8) {
                    // Chips that don't fit are cut at the edge, never
                    // wrapped. minWidth 0: without it a long row reports its
                    // own width and pushes the card past both screen edges.
                    HStack(spacing: 8) {
                        ForEach(Array(cardTags(card).enumerated()), id: \.offset) { _, chip in
                            Text(chip)
                                .font(LokipsFont.sans(14, .semibold))
                                .foregroundStyle(accent)
                                .lineLimit(1)
                                .fixedSize()
                                .padding(.horizontal, 11)
                                .frame(height: 24)
                                .background(chipFill, in: Capsule())
                        }
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                    .clipped()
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
            // The mock puts the 1.5 border outside the padding; SwiftUI
            // draws it over the content box, so the padding carries it.
            .padding(.horizontal, 17.5)
            .padding(.vertical, 15.5)
            .background(Color.lokipsSurface)
            .clipShape(RoundedRectangle(cornerRadius: SearchFrost.cardRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SearchFrost.cardRadius, style: .continuous)
                    .stroke(border, lineWidth: 1.5)
            )
            // The soft blue glow, light mode only.
            .shadow(color: isDark ? .clear : SearchFrost.badgeBlue.opacity(0.15),
                    radius: 20, y: 4)
            .contentShape(RoundedRectangle(cornerRadius: SearchFrost.cardRadius, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

/// The filled pill, with a dot that pulses only for a live or breaking card.
private struct SearchHeroBadge: View {
    let label: String
    let colorName: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var dim = false

    private var pulses: Bool {
        let lower = label.lowercased()
        return lower.contains("live") || lower.contains("breaking")
    }

    var body: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(.white.opacity(0.7))
                .frame(width: 8, height: 8)
                .opacity(dim ? 0.25 : 1)
            Text(label.uppercased())
                .font(LokipsFont.sans(12, .bold))
                .tracking(1.2)
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .padding(.horizontal, 12)
        .frame(height: 24)
        .background(heroBadgeFill(colorName), in: Capsule())
        .onAppear {
            guard pulses, !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) {
                dim = true
            }
        }
    }
}

// MARK: - The rows under the cards

/// Section titles on the browse tabs ("Rising in India", "More stories").
struct SearchSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(LokipsFont.sans(19, .bold))
            .foregroundStyle(.lokipsInk)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 6)
    }
}

/// One shell for both lists: a kicker, a title, a count, an optional
/// trailing graphic, and a full-bleed hairline.
struct SearchListRow<Content: View, Trailing: View>: View {
    let onOpen: () -> Void
    @ViewBuilder var content: () -> Content
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        VStack(spacing: 0) {
            Button(action: onOpen) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 0) { content() }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    trailing()
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Rectangle().fill(SearchFrost.hairline).frame(height: 1)
        }
    }
}

/// The kicker over a row's title: "1 · POLITICS", "THE HINDU · 3H".
struct SearchKicker: View {
    let text: String

    var body: some View {
        Text(text.uppercased())
            .font(LokipsFont.sans(12, .semibold))
            .tracking(1.2)
            .foregroundStyle(.lokipsMuted)
            .lineLimit(1)
    }
}

/// A "Rising in India" row: rank · category, the hashtag, the count, and the
/// trend's own sparkline.
struct SearchTrendRow: View {
    let rank: Int
    let row: TrendingRow
    let onOpen: () -> Void

    private var tag: String {
        row.hashtag.hasPrefix("#") ? String(row.hashtag.dropFirst()) : row.hashtag
    }

    var body: some View {
        SearchListRow(onOpen: onOpen) {
            // The category comes from the server's categorizer; the
            // `/trending/topics` fallback has none.
            SearchKicker(text: "\(rank) · \(row.category ?? "Trending")")
            Text("#\(tag)")
                .font(LokipsFont.sans(18, .bold))
                .foregroundStyle(.lokipsInk)
                .lineLimit(1)
                .padding(.top, 2)
            Text(postsOnLokips(row.postCount))
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .padding(.top, 1)
        } trailing: {
            // No series, no graph — never a made-up line.
            if row.spark.count > 1 {
                Sparkline(values: row.spark)
                    .frame(width: 48, height: 24)
            }
        }
    }
}

/// A News "More stories" row: source · time, headline, count.
struct SearchFeatureRow: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        SearchListRow(onOpen: onTap) {
            SearchKicker(text: card.badgeLabel)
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
                    .padding(.top, 1)
            }
        } trailing: {
            EmptyView()
        }
    }
}

/// The row's 7-day trend, scaled to its own range.
struct Sparkline: View {
    let values: [Int]

    var body: some View {
        GeometryReader { geo in
            Path { path in
                let points = Self.points(values, width: geo.size.width,
                                         height: geo.size.height, pad: 2)
                for (index, point) in points.enumerated() {
                    if index == 0 { path.move(to: point) } else { path.addLine(to: point) }
                }
            }
            .stroke(Color.lokipsBlue,
                    style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
        .accessibilityHidden(true)
    }

    /// Web's `sparkPoints` rule, which Android follows too: scaled to the
    /// series' own min and max, rising up the box; a flat series is drawn on
    /// the mid-line rather than at the bottom.
    static func points(_ values: [Int], width: CGFloat, height: CGFloat,
                       pad: CGFloat) -> [CGPoint] {
        guard values.count > 1, let min = values.min(), let max = values.max() else { return [] }
        let span = max - min
        return values.enumerated().map { index, value in
            let x = pad + CGFloat(index) * (width - 2 * pad) / CGFloat(values.count - 1)
            let y = span == 0
                ? height / 2
                : height - pad - CGFloat(value - min) * (height - 2 * pad) / CGFloat(span)
            return CGPoint(x: x, y: y)
        }
    }
}
