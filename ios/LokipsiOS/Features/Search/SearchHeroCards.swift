import SwiftUI

/// The admin-published cards on Search (Admin Dev Handoff, step 7; design
/// "Lokips FrostGlass PhoneFormat"): the Trending hero, the News heroes and
/// the News "More stories" rows. A tap goes through `onTap` — SearchView
/// opens a topic's hashtag feed or an article in-app.
enum SearchCardColors {
    /// Badge fills from the handoff: blue #0284C7, dark #0C4A6E, red #DC2626.
    static func badge(_ name: String) -> Color {
        switch name {
        case "dark": return Color(hex: 0x0C4A6E)
        case "red":  return Color(hex: 0xDC2626)
        default:     return Color(hex: 0x0284C7)
        }
    }

    static let accent = Color.lokipsAdaptive(light: 0x0284C7, dark: 0x38BDF8)
    static let border = Color.lokipsAdaptive(light: 0x7DD3FC, dark: 0x0C4A6E)
    static let chipFill = Color.lokipsAdaptive(light: 0xE0F2FE, dark: 0x0C2A3E)
    /// The soft band the hero cards sit on (sky-100 fading into the page).
    static let band = Color.lokipsAdaptive(light: 0xE0F2FE, dark: 0x0A1A26)
}

/// "19.2K posts on Lokips".
func postsOnLokips(_ count: Int) -> String {
    "\(CompactNumber.format(count)) \(count == 1 ? "post" : "posts") on Lokips"
}

/// Hero cards stacked on the light-blue band.
struct SearchHeroBand: View {
    let cards: [HeroCard]
    let onTap: (HeroCard) -> Void

    var body: some View {
        VStack(spacing: 12) {
            ForEach(cards) { card in
                SearchHeroCard(card: card) { onTap(card) }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity)
        .background(
            LinearGradient(colors: [SearchCardColors.band, .lokipsBackground], startPoint: .top, endPoint: .bottom)
        )
    }
}

struct SearchHeroCard: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    HeroBadge(label: card.badgeLabel, fill: SearchCardColors.badge(card.badgeColor))
                    Spacer(minLength: 0)
                    if card.postCount > 0 {
                        Text(postsOnLokips(card.postCount))
                            .font(LokipsFont.sans(13, .semibold))
                            .foregroundStyle(SearchCardColors.accent)
                            .lineLimit(1)
                    }
                }
                Text(card.headline)
                    .font(LokipsFont.sans(17, .bold))
                    .foregroundStyle(.lokipsInk)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Divider().overlay(Color.lokipsBorder)
                HStack(spacing: 8) {
                    // Chips that don't fit are cut at the edge rather than wrapped.
                    HStack(spacing: 6) {
                        ForEach(Array(card.chips.prefix(4).enumerated()), id: \.offset) { _, chip in
                            Text(chip)
                                .font(LokipsFont.sans(13, .semibold))
                                .foregroundStyle(SearchCardColors.accent)
                                .lineLimit(1)
                                .fixedSize()
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(SearchCardColors.chipFill, in: Capsule())
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .clipped()
                    if !card.ctaLabel.isEmpty {
                        Text(card.ctaLabel)
                            .font(LokipsFont.sans(14, .bold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                            .fixedSize()
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                            .background(Color.lokipsBlue, in: Capsule())
                    }
                }
            }
            .padding(16)
            .background(Color.lokipsSurface, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(SearchCardColors.border, lineWidth: 1.5))
            .shadow(color: Color(hex: 0x0284C7).opacity(0.10), radius: 8, y: 2)
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }
}

/// The pill top-left: uppercased label after a dot that pulses only for a
/// "live" or "breaking" card.
private struct HeroBadge: View {
    let label: String
    let fill: Color

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false

    private var pulses: Bool {
        let l = label.lowercased()
        return l.contains("live") || l.contains("breaking")
    }

    var body: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(Color.white.opacity(0.85))
                .frame(width: 7, height: 7)
                .scaleEffect(pulse ? 1.4 : 1)
                .opacity(pulse ? 0.4 : 1)
            Text(label.uppercased())
                .font(LokipsFont.sans(12, .bold))
                .tracking(1.2)
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(fill, in: Capsule())
        .onAppear {
            guard pulses, !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { pulse = true }
        }
    }
}

/// A News "More stories" row: source · time, headline, posts on Lokips.
struct SearchFeatureRow: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            Button(action: onTap) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(card.badgeLabel.uppercased())
                        .font(LokipsFont.sans(12, .medium))
                        .tracking(1)
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                    Text(card.headline)
                        .font(LokipsFont.sans(16, .bold))
                        .foregroundStyle(.lokipsInk)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    if card.postCount > 0 {
                        Text(postsOnLokips(card.postCount))
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Divider().overlay(Color.lokipsBorder)
        }
    }
}

/// Section titles on the browse tabs ("Rising in India", "More stories").
struct SearchSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(LokipsFont.sans(19, .bold))
            .foregroundStyle(.lokipsInk)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 16)
            .padding(.bottom, 4)
    }
}
