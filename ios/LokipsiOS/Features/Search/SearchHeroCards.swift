import SwiftUI

/// The admin-published cards on Search (Admin Dev Handoff, step 7): the
/// Trending hero, the News heroes and the News "More stories" rows. The
/// handoff's mock ("FrostGlass") sets the content; the look is the app's own
/// (`lokipsCard`, the `lokips*` palette, the list-row type). A tap goes
/// through `onTap` — SearchView opens a topic's hashtag feed or an article
/// in-app.

/// "19.2K posts on Lokips".
func postsOnLokips(_ count: Int) -> String {
    "\(CompactNumber.format(count)) \(count == 1 ? "post" : "posts") on Lokips"
}

/// The admin's `badge_color` on the app palette: blue → brand, dark → ink,
/// red → error. Anything else is blue.
func heroBadgeFill(_ name: String) -> Color {
    switch name {
    case "dark": return .lokipsInk
    case "red":  return .lokipsError
    default:     return .lokipsBlue
    }
}

/// Hero cards stacked on the page background.
struct SearchHeroStack: View {
    let cards: [HeroCard]
    let onTap: (HeroCard) -> Void

    var body: some View {
        VStack(spacing: 12) {
            ForEach(cards) { card in
                SearchHeroCard(card: card) { onTap(card) }
            }
        }
        .padding(16)
    }
}

struct SearchHeroCard: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    HeroBadge(label: card.badgeLabel, colorName: card.badgeColor)
                    Spacer(minLength: 0)
                    if card.postCount > 0 {
                        Text(postsOnLokips(card.postCount))
                            .font(LokipsFont.sans(13))
                            .foregroundStyle(.lokipsMuted)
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
                    // minWidth 0: without it a long row reports its own width
                    // and pushes the card past both screen edges.
                    HStack(spacing: 6) {
                        ForEach(Array(card.chips.prefix(4).enumerated()), id: \.offset) { _, chip in
                            Text(chip)
                                .font(LokipsFont.sans(12, .semibold))
                                .foregroundStyle(.lokipsInk)
                                .lineLimit(1)
                                .fixedSize()
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(Color.lokipsHover)
                                .clipShape(Capsule())
                        }
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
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
            .lokipsCard()
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }
}

/// The pill top-left, after a dot that pulses only for a "live" or
/// "breaking" card. Text is the fill's inverse (white, or the page colour on ink).
private struct HeroBadge: View {
    let label: String
    let colorName: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false

    private var pulses: Bool {
        let l = label.lowercased()
        return l.contains("live") || l.contains("breaking")
    }

    var body: some View {
        let text: Color = colorName == "dark" ? .lokipsBackground : .white
        HStack(spacing: 6) {
            Circle()
                .fill(text.opacity(0.85))
                .frame(width: 6, height: 6)
                .scaleEffect(pulse ? 1.4 : 1)
                .opacity(pulse ? 0.4 : 1)
            Text(label)
                .font(LokipsFont.sans(12, .bold))
                .foregroundStyle(text)
                .lineLimit(1)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(heroBadgeFill(colorName), in: Capsule())
        .onAppear {
            guard pulses, !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { pulse = true }
        }
    }
}

/// A News "More stories" row, the same shape as a Trending row: source · time,
/// headline, posts on Lokips.
struct SearchFeatureRow: View {
    let card: HeroCard
    let onTap: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            Button(action: onTap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(card.badgeLabel)
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(.lokipsMuted)
                        .lineLimit(1)
                    Text(card.headline)
                        .font(LokipsFont.sans(17, .bold))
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

/// Section titles on the browse tabs ("Rising in India", "More stories") —
/// the feed's "Who to follow" header.
struct SearchSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(LokipsFont.sans(18, .bold))
            .foregroundStyle(.lokipsInk)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 4)
    }
}
