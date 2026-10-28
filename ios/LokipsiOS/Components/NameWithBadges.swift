import SwiftUI
import UIKit

/// A name's font, plus the two measurements the badges need (A4).
///
/// **It renders with the app's own font, not the system one.** The spec's
/// version builds everything from `UIFont.systemFont`; this app writes every
/// name in Inter through `LokipsFont.sans`, and switching to SF Pro would
/// change the look of every name on every screen — which the badge spec
/// explicitly forbids. So the SwiftUI `Font` stays exactly what each screen
/// already passes, and `UIFont` is used only to measure.
struct NameFont {
    /// What the name is drawn with — unchanged from what the screen used.
    let font: Font
    /// The size it was asked for, before Dynamic Type scaling.
    let pointSize: CGFloat
    /// The face used for measuring. Inter when it is registered, the system
    /// font otherwise, which differs by about a point of cap height — close
    /// enough that the badge is still centred on the capitals.
    let measuring: UIFont

    /// `Font.custom(_:size:)` scales relative to body, so the measurements
    /// have to as well, or the badge would stay put while the name grew.
    private var scaledSize: CGFloat {
        UIFontMetrics(forTextStyle: .body).scaledValue(for: pointSize)
    }

    /// The name's size × 0.88, to the nearest half point, never under 13.
    var badgeSize: CGFloat {
        max(13, ((scaledSize * 0.88) * 2).rounded() / 2)
    }

    /// Half of this sits above the baseline, which is the middle of the
    /// capital letters — where the badge's centre belongs.
    var capHeight: CGFloat {
        measuring.withSize(scaledSize).capHeight
    }

    /// A screen that draws its name with the **system** font rather than
    /// Inter, so its look is kept exactly as it was.
    static func system(_ size: CGFloat, _ weight: Font.Weight = .semibold) -> NameFont {
        NameFont(
            font: .system(size: size, weight: weight),
            pointSize: size,
            measuring: .systemFont(ofSize: size, weight: weight.uiWeight)
        )
    }

    /// The app's name font: Inter at `size`, with the cap height of the real
    /// face where iOS has it.
    static func lokips(_ size: CGFloat, _ weight: Font.Weight = .semibold) -> NameFont {
        NameFont(
            font: LokipsFont.sans(size, weight),
            pointSize: size,
            measuring: UIFont(name: "Inter", size: size)
                ?? .systemFont(ofSize: size, weight: weight.uiWeight)
        )
    }
}

private extension Font.Weight {
    var uiWeight: UIFont.Weight {
        switch self {
        case .bold: return .bold
        case .semibold: return .semibold
        case .medium: return .medium
        case .heavy: return .heavy
        case .light: return .light
        default: return .regular
        }
    }
}

/// One row for every name in the app: **name → verified seal → plan badge**.
///
/// That order is the whole reason this exists as a component. The profile
/// used to put the crown first and search put the tick first; now every
/// screen reads the same way round, at one size, centred on the capital
/// letters. The name truncates; the badges never do.
///
/// It takes the plan directly rather than a badge view, so no screen can
/// pass a crown of its own size or put it on the wrong side.
struct NameWithBadges: View {
    /// The name, or "@handle" where a surface shows only a handle.
    let text: String
    let isVerified: Bool
    var plan: SubscriptionTier = .free
    let nameFont: NameFont
    var color: Color = .lokipsInk
    /// The seal's colour: organisations are gold, everyone else blue.
    var userType: UserType = .individual
    /// False only for the Drops ring labels, which are too narrow for two
    /// badges (A4).
    var showPlan = true
    /// Over a photo or a video — the Drops viewer, Clips, the reshare
    /// header — where both badges need a shadow to survive any picture.
    var overMedia = false

    /// Only here so the row re-measures when the text size changes.
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        // Read once, outside the alignment closures.
        let capHeight = nameFont.capHeight
        let size = nameFont.badgeSize
        return HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(text)
                .font(nameFont.font)
                .foregroundStyle(color)
                .lineLimit(1)
                .truncationMode(.tail)
                .layoutPriority(0)
            if isVerified {
                badge(VerifiedBadge(size: size, userType: userType), capHeight: capHeight)
            }
            if showPlan, plan.showsBadge {
                badge(SubscriptionBadge(tier: plan, size: size), capHeight: capHeight)
            }
        }
        // "Bapu Seth, Verified, Bureaucrat plan" as one element, with no
        // character standing in for either badge.
        .accessibilityElement(children: .combine)
    }

    /// Centred on the capital letters, never squeezed, and shadowed only
    /// over media.
    private func badge(_ view: some View, capHeight: CGFloat) -> some View {
        view
            .alignmentGuide(.firstTextBaseline) { d in d.height / 2 + capHeight / 2 }
            .fixedSize()
            // A long name gives way; the badges stay whole.
            .layoutPriority(1)
            .shadow(color: .black.opacity(overMedia ? 0.3 : 0), radius: 2, y: 1)
    }
}

extension NameWithBadges {
    /// The old spelling, from the verified badge file, before plans arrived.
    init(name: String, isVerified: Bool, nameFont: NameFont,
         nameColor: Color = .lokipsInk, userType: UserType = .individual) {
        self.init(text: name, isVerified: isVerified, nameFont: nameFont,
                  color: nameColor, userType: userType)
    }
}

/// The characters a display name may not contain (C2), so the app can say so
/// before the server does. The server is still the authority — this only
/// saves a round trip.
enum DisplayNameRules {
    static let refusedMessage = "Names can't include check marks or badge symbols."

    /// Check marks, ballot boxes, the square root sign people use as a tick,
    /// the two "badge" shapes — **and the status symbols people reach for
    /// when they can't have a real badge**: crowns, chess royalty, a
    /// shield, medals and a gem. Those five were missing, so a name could
    /// pass the app's own check and then be refused by the server, which is
    /// the round trip this rule exists to save.
    private static let refused: Set<Character> = [
        // Ticks and ballot boxes.
        "\u{2713}", "\u{2714}", "\u{2705}", "\u{2611}",
        "\u{1F5F8}", "\u{1F5F9}", "\u{221A}",
        // The old badge shapes.
        "\u{1F535}", "\u{1F4A0}",
        // Crowns and chess royalty.
        "\u{1F451}", "\u{2654}", "\u{2655}", "\u{265A}", "\u{265B}",
        // Shield, medals, gem.
        "\u{1F6E1}", "\u{1F3C5}", "\u{1F396}", "\u{1F48E}",
    ]

    /// Nil when the name is allowed. Compared after NFKC normalisation, so a
    /// look-alike form is caught too — the same rule the server applies.
    static func refusal(for name: String) -> String? {
        let normalised = name.precomposedStringWithCompatibilityMapping
        let hit = normalised.contains { character in
            refused.contains(character)
                || character.unicodeScalars.contains { refused.contains(Character($0)) }
        }
        return hit ? refusedMessage : nil
    }
}

#if DEBUG
#Preview("Names") {
    VStack(alignment: .leading, spacing: 20) {
        NameWithBadges(text: "Bapu Seth", isVerified: true, plan: .bureaucrat,
                       nameFont: .lokips(28, .bold))
        NameWithBadges(text: "Riya Sharma", isVerified: true, plan: .portfolio,
                       nameFont: .lokips(17, .semibold))
        NameWithBadges(text: "Kabir Mehta", isVerified: false, plan: .bureaucrat,
                       nameFont: .lokips(16, .semibold))
        NameWithBadges(text: "Plain Person", isVerified: false,
                       nameFont: .lokips(16, .semibold))
        NameWithBadges(text: "A very long display name that will not fit on one line",
                       isVerified: true, plan: .bureaucrat,
                       nameFont: .lokips(16, .semibold))
    }
    .padding()
}

#Preview("Largest text") {
    NameWithBadges(name: "Bapu Seth", isVerified: true, nameFont: .lokips(17, .semibold))
        .padding()
        .environment(\.dynamicTypeSize, .accessibility5)
}

#Preview("Dark") {
    NameWithBadges(name: "Bapu Seth", isVerified: true, nameFont: .lokips(28, .bold))
        .padding()
        .preferredColorScheme(.dark)
}
#endif
