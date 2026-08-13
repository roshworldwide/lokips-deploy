import SwiftUI

// =============================================================================
// Lokips Design System — native rendering of the WEB design language.
//
// Source of truth: src/index.css (tokens) + the literal palette used across the
// web pages (src/pages/Auth.tsx et al.). Where the web's oklch "indigo" tokens
// and the literal hex values disagree, the literal X-style palette wins — that's
// what actually ships on the web.
//
//   ink/foreground  #0F1419   muted  #536471   brand/primary  #1D9BF0
//   border/divider  #CFD9DE   hover  #EFF3F4   surface        #FFFFFF
//   error #F4212E   success #00BA7C
//
// Shape: pill buttons (Capsule), cards/modals 16pt corners, inputs 4–10pt with a
// #CFD9DE border that turns brand-blue on focus. Type: Inter (sans), JetBrains
// Mono (code). Dark variants mirror the web .dark tokens (X-style dim).
// =============================================================================

// MARK: - Color tokens

extension Color {
    /// sRGB from a 0xRRGGBB literal.
    init(hex: UInt, alpha: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: alpha
        )
    }

    /// Light/dark adaptive color so iOS dark mode mirrors the web `.dark` theme.
    static func lokipsAdaptive(light: UInt, dark: UInt) -> Color {
        Color(uiColor: UIColor { traits in
            UIColor(Color(hex: traits.userInterfaceStyle == .dark ? dark : light))
        })
    }

    // Brand
    static let lokipsBlue = Color(hex: 0x1D9BF0)
    /// The web's disabled-blue (e.g. onboarding "Next" before 3 selections).
    static let lokipsBlueDisabled = Color.lokipsAdaptive(light: 0x8ECDF8, dark: 0x0F4C75)

    // Text
    static let lokipsInk = Color.lokipsAdaptive(light: 0x0F1419, dark: 0xE7E9EA)
    static let lokipsMuted = Color.lokipsAdaptive(light: 0x536471, dark: 0x71767B)

    // Surfaces
    static let lokipsBackground = Color.lokipsAdaptive(light: 0xFFFFFF, dark: 0x000000)
    static let lokipsSurface = Color.lokipsAdaptive(light: 0xFFFFFF, dark: 0x16181C)

    // Lines + fills
    static let lokipsBorder = Color.lokipsAdaptive(light: 0xCFD9DE, dark: 0x2F3336)
    /// Hover/pressed fill (#EFF3F4 on web).
    static let lokipsHover = Color.lokipsAdaptive(light: 0xEFF3F4, dark: 0x16181C)

    // Semantic
    static let lokipsError = Color(hex: 0xF4212E)
    static let lokipsSuccess = Color(hex: 0x00BA7C)
    /// Liked-heart accent (Twitter-style pink, web #F91880).
    static let lokipsLike = Color(hex: 0xF91880)
}

/// Lets the tokens be used with the `.foregroundStyle(.lokipsBlue)` shorthand
/// (the same mechanism SwiftUI uses for `.red` etc.).
extension ShapeStyle where Self == Color {
    static var lokipsBlue: Color { .lokipsBlue }
    static var lokipsBlueDisabled: Color { .lokipsBlueDisabled }
    static var lokipsInk: Color { .lokipsInk }
    static var lokipsMuted: Color { .lokipsMuted }
    static var lokipsBackground: Color { .lokipsBackground }
    static var lokipsSurface: Color { .lokipsSurface }
    static var lokipsBorder: Color { .lokipsBorder }
    static var lokipsHover: Color { .lokipsHover }
    static var lokipsError: Color { .lokipsError }
    static var lokipsSuccess: Color { .lokipsSuccess }
    static var lokipsLike: Color { .lokipsLike }
}

// MARK: - Typography

/// Inter (sans) + JetBrains Mono, bundled as variable TTFs. `.weight()` maps to
/// the variable wght axis. Mirrors the web text scale.
enum LokipsFont {
    static func sans(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        Font.custom("Inter", size: size).weight(weight)
    }

    static func mono(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        Font.custom("JetBrains Mono", size: size).weight(weight)
    }
}

extension Text {
    /// Convenience: `Text("…").lokipsSans(15, .semibold)`.
    func lokipsSans(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Text {
        self.font(LokipsFont.sans(size, weight))
    }
}

// MARK: - Pill button style (web: rounded-full)

struct LokipsPillButtonStyle: ButtonStyle {
    enum Kind {
        case filled          // #1D9BF0 bg, white text
        case outline         // transparent, #CFD9DE border, ink text
        case outlineBrand    // transparent, #1D9BF0 border + text
    }

    var kind: Kind = .filled
    var isEnabled: Bool = true
    var height: CGFloat = 48
    var fontSize: CGFloat = 15
    /// Opt out of the full-bleed width for the compact inline capsules that sit
    /// next to a flexible sibling (Settings' "Verify"/"Add" — Android's
    /// `SettingsFilledPill`). The default stays full-width: it is load-bearing
    /// for the auth and premium CTAs.
    var hugsContent: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(LokipsFont.sans(fontSize, .bold))
            .padding(.horizontal, hugsContent ? 18 : 0)
            .frame(maxWidth: hugsContent ? nil : .infinity)
            .frame(height: height)
            .foregroundStyle(foreground)
            .background(background)
            .overlay(Capsule().stroke(borderColor, lineWidth: borderColor == .clear ? 0 : 1))
            .clipShape(Capsule())
            .opacity(configuration.isPressed ? 0.85 : 1)
    }

    private var foreground: Color {
        switch kind {
        case .filled: return .white
        case .outline: return isEnabled ? .lokipsInk : .lokipsMuted
        case .outlineBrand: return .lokipsBlue
        }
    }
    private var background: Color {
        switch kind {
        case .filled: return isEnabled ? .lokipsBlue : .lokipsBlueDisabled
        case .outline, .outlineBrand: return .clear
        }
    }
    private var borderColor: Color {
        switch kind {
        case .filled: return .clear
        case .outline: return .lokipsBorder
        case .outlineBrand: return .lokipsBlue
        }
    }
}

// MARK: - Card surface (web: rounded-2xl, border, white surface)

struct LokipsCardModifier: ViewModifier {
    var padding: CGFloat = 16
    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(Color.lokipsSurface)
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

extension View {
    func lokipsCard(padding: CGFloat = 16) -> some View {
        modifier(LokipsCardModifier(padding: padding))
    }
}

// MARK: - Simple bordered input (web text inputs; used by Forgot/Phone-verify)

struct LokipsTextFieldStyle: TextFieldStyle {
    func _body(configuration: TextField<Self._Label>) -> some View {
        configuration
            .font(LokipsFont.sans(17))
            .foregroundStyle(.lokipsInk)
            .padding(.horizontal, 12)
            .padding(.vertical, 14)
            .background(Color.lokipsSurface)
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
    }
}

// MARK: - Web-style text field (mirrors Auth.tsx FloatingInput)

/// A bordered input that floats its label up on focus/fill, with the web's
/// #CFD9DE → #1D9BF0 (focus) / #F4212E (error) border treatment.
struct LokipsFloatingField: View {
    let label: String
    @Binding var text: String
    var isSecure: Bool = false
    var error: String? = nil
    var keyboard: UIKeyboardType = .default
    var autocapitalization: TextInputAutocapitalization = .never
    /// Optional trailing control (e.g. a show/hide eye).
    var trailing: AnyView? = nil

    @FocusState private var focused: Bool

    private var active: Bool { focused || !text.isEmpty }
    private var borderColor: Color {
        if error != nil { return .lokipsError }
        return focused ? .lokipsBlue : .lokipsBorder
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .leading) {
                Text(label)
                    .font(LokipsFont.sans(active ? 13 : 17))
                    .foregroundStyle(error != nil ? Color.lokipsError : (focused ? Color.lokipsBlue : Color.lokipsMuted))
                    .offset(y: active ? -12 : 0)
                    .animation(.easeOut(duration: 0.15), value: active)

                HStack(spacing: 8) {
                    Group {
                        if isSecure {
                            SecureField("", text: $text)
                        } else {
                            TextField("", text: $text)
                        }
                    }
                    .font(LokipsFont.sans(17))
                    .foregroundStyle(.lokipsInk)
                    .focused($focused)
                    .keyboardType(keyboard)
                    .textInputAutocapitalization(autocapitalization)
                    .autocorrectionDisabled()
                    .accessibilityLabel(label)   // the visible label is a decorative Text
                    .offset(y: active ? 8 : 0)

                    if let trailing { trailing }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(height: 56)
            .overlay(RoundedRectangle(cornerRadius: 4).stroke(borderColor, lineWidth: 1))

            if let error {
                Text(error)
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsError)
            }
        }
    }
}
