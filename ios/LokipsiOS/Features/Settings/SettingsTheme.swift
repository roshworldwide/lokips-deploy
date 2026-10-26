import SwiftUI
import UIKit

/// A3.1. The app's own tokens are a different palette (`lokipsBlue` is
/// `#1D9BF0`, `lokipsBackground` is pure white), so these are new rather
/// than reused — B5.1 only says to reuse them if the values already match.
/// The two reds and two blues are chosen to pass 4.5:1 on their group
/// background.
enum SettingsTheme {
    static let pageBackground = Color(light: 0xF4F6F9, dark: 0x0C1424)
    static let groupBackground = Color(light: 0xFFFFFF, dark: 0x1A2333)
    static let searchField = Color(light: 0xE9EDF2, dark: 0x1A2333)
    static let divider = Color(light: 0xE3E8EF, dark: 0x263247)
    static let pressed = Color(light: 0xEEF2F7, dark: 0x222D40)
    static let textPrimary = Color(light: 0x122033, dark: 0xF2F5F9)
    static let textSecondary = Color(light: 0x5B6B80, dark: 0x9AA8BA)
    static let icon = textPrimary
    static let accent = Color(light: 0x1565F0, dark: 0x1565F0)
    static let accentText = Color(light: 0x1565F0, dark: 0x5B9BFF)
    static let accentWash = Color(light: 0x1565F0, dark: 0x5B9BFF, lightAlpha: 0.10, darkAlpha: 0.14)
    static let danger = Color(light: 0xC62F35, dark: 0xFF5C61)
    static let success = Color(light: 0x1F8A4C, dark: 0x4CC38A)

    /// A3.3 geometry, in one place so a page and its tests agree.
    static let sideInset: CGFloat = 16
    static let groupRadius: CGFloat = 14
    static let rowMinHeight: CGFloat = 52
    static let iconInset: CGFloat = 52
    static let sectionSpacing: CGFloat = 24
    /// UIKit's own tint for `SFSafariViewController`.
    static let accentUIColor = UIColor(red: 0x15 / 255, green: 0x65 / 255, blue: 0xF0 / 255, alpha: 1)
}

extension Color {
    init(light: UInt32, dark: UInt32, lightAlpha: CGFloat = 1, darkAlpha: CGFloat = 1) {
        func ui(_ hex: UInt32, _ a: CGFloat) -> UIColor {
            UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255,
                    green: CGFloat((hex >> 8) & 0xFF) / 255,
                    blue: CGFloat(hex & 0xFF) / 255,
                    alpha: a)
        }
        self = Color(UIColor { $0.userInterfaceStyle == .dark ? ui(dark, darkAlpha) : ui(light, lightAlpha) })
    }
}
