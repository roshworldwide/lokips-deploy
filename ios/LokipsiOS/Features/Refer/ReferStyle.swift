import SwiftUI
import UIKit

/// Colours from Grok's build (A2). Light and dark resolve automatically.
enum ReferColor {
    static let paper = dynamic(0xFFFFFF, 0x0B1220)
    static let surface = dynamic(0xFFFFFF, 0x111A2B)
    static let ink = dynamic(0x14344C, 0xE8EEF7)
    static let muted = dynamic(0x4D7390, 0x9FB0C8)
    static let faint = dynamic(0x7EA6BF, 0x6F86A3)
    static let line = dynamic(0xC3E6F6, 0x22314A)
    static let blue = fixed(0x6EC4F8)
    static let bluePressed = fixed(0x4EB4F3)
    static let blueInk = dynamic(0x178FC9, 0x6EC4F8)
    static let blueSoft = dynamic(0xD4F1FC, 0x16324A)
    static let blueWash = dynamic(0xF3FBFE, 0x0F2236)
    static let onBlue = fixed(0x083048)
    static let ribbon = fixed(0xF0A202)
    static let prize = fixed(0xE23B78)
    static let tileInk = fixed(0x14344C)          // the dark "D" tile, same in both modes
    static let scrim = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor.black.withAlphaComponent(0.6)
            : referUIColor(0x14344C).withAlphaComponent(0.4)
    })

    static func fixed(_ rgb: UInt32) -> Color { Color(uiColor: referUIColor(rgb)) }

    private static func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? referUIColor(dark) : referUIColor(light) })
    }
}

func referUIColor(_ rgb: UInt32) -> UIColor {
    UIColor(red: CGFloat((rgb >> 16) & 0xFF) / 255,
            green: CGFloat((rgb >> 8) & 0xFF) / 255,
            blue: CGFloat(rgb & 0xFF) / 255,
            alpha: 1)
}

/// Type styles (A2): exact sizes that still follow Dynamic Type.
enum ReferType {
    case title, heading, section, body, small, smallMedium, smallSemibold, tiny

    var spec: (size: CGFloat, weight: UIFont.Weight, style: UIFont.TextStyle) {
        switch self {
        case .title: (30, .semibold, .title1)
        case .heading: (18, .semibold, .headline)
        case .section: (16, .semibold, .callout)
        case .body: (16, .regular, .callout)
        case .small: (14, .regular, .subheadline)
        case .smallMedium: (14, .medium, .subheadline)
        case .smallSemibold: (14, .semibold, .subheadline)
        case .tiny: (12, .semibold, .caption1)
        }
    }
}

private struct ReferTypeModifier: ViewModifier {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize   // re-renders when the text size changes
    let type: ReferType

    func body(content: Content) -> some View {
        let spec = type.spec
        let base = UIFont.systemFont(ofSize: spec.size, weight: spec.weight)
        // Scaled for SwiftUI's text size, so previews and any app-wide .dynamicTypeSize limit apply.
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(dynamicTypeSize))
        let scaled = UIFontMetrics(forTextStyle: spec.style).scaledFont(for: base, compatibleWith: traits)
        return content
            .font(Font(scaled as CTFont))
            .tracking(type == .title ? -0.5 : 0)
            .lineSpacing(type == .body ? max(0, scaled.pointSize * 1.625 - scaled.lineHeight) : 0)
    }
}

extension View {
    func referType(_ type: ReferType) -> some View { modifier(ReferTypeModifier(type: type)) }
}

/// Filled and secondary buttons (A2): 44 tall, corner 12.
struct ReferButtonStyle: ButtonStyle {
    enum Kind { case filled, secondary }
    var kind: Kind = .filled
    var fullWidth = false
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .referType(.smallSemibold)
            .lineLimit(2)                              // long labels wrap at large text sizes
            .multilineTextAlignment(.center)
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .foregroundStyle(kind == .filled ? ReferColor.onBlue : ReferColor.ink)
            .background {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(kind == .filled
                          ? (configuration.isPressed ? ReferColor.bluePressed : ReferColor.blue)
                          : (configuration.isPressed ? ReferColor.blueWash : ReferColor.surface))
            }
            .overlay {
                if kind == .secondary {
                    RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(ReferColor.line, lineWidth: 1)
                }
            }
            .opacity(isEnabled ? 1 : 0.5)
            .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

/// The 28-corner bordered card used on the hub and pages.
struct ReferCard<Content: View>: View {
    @Environment(\.referCardPressed) private var pressed   // set by ReferCardButtonStyle
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ReferColor.surface, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 28, style: .continuous)
                    .strokeBorder(pressed ? ReferColor.blue : ReferColor.line, lineWidth: 1)
            }
    }
}

/// Makes a whole card tappable, with the blue border while pressed (A4).
struct ReferCardButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .environment(\.referCardPressed, configuration.isPressed)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

private struct ReferCardPressedKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    var referCardPressed: Bool {
        get { self[ReferCardPressedKey.self] }
        set { self[ReferCardPressedKey.self] = newValue }
    }
}

/// "Claimed", "Coming soon", "Ready to claim".
struct ReferChip: View {
    let text: String
    var body: some View {
        Text(text)
            .referType(.tiny)
            .foregroundStyle(ReferColor.blueInk)
            .padding(.horizontal, 8)
            .frame(minHeight: 24)
            .background(ReferColor.blueSoft, in: Capsule())
            .fixedSize()
    }
}

/// The curve every Refer animation uses: (0.22, 1, 0.36, 1).
extension Animation {
    static func refer(_ seconds: Double) -> Animation { .timingCurve(0.22, 1, 0.36, 1, duration: seconds) }
}
