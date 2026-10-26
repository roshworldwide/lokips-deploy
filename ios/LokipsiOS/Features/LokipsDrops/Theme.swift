import SwiftUI
import CoreText

enum DropTheme {
    static let blue = Color(hex: 0x1565F0)
    static let blueDeep = Color(hex: 0x0C4EC4)
    static let ink = Color(hex: 0x122033)
    static let muted = Color(hex: 0x5C6B80)
    static let faint = Color(hex: 0x8B98AB)
    static let paper = Color.white
    static let wash = Color(hex: 0xF4F7FB)
    static let stage = Color(hex: 0x0C1424)
    static let stageFg = Color(hex: 0xF5F8FF)
    static let stageDim = Color(hex: 0xB7C3D6)
    static let silver = Color(hex: 0xA8B2BF)
    static let pink = Color(hex: 0xE23B8A)
    static let ring: CGFloat = 77.6
    static let label = Font.system(size: 11, weight: .medium)

    static func registerFonts() {
        guard let url = Bundle.main.url(forResource: "Caveat-Bold", withExtension: "ttf") else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }

    static func caveat(_ size: CGFloat) -> Font { .custom("Caveat", size: size) }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

struct DropRing<Content: View>: View {
    var unseen: Bool
    @ViewBuilder var content: () -> Content
    var body: some View {
        content()
            .frame(width: DropTheme.ring - 14, height: DropTheme.ring - 14)
            .clipShape(Circle())
            .padding(3)
            .background(Circle().fill(DropTheme.paper))
            .padding(4)
            .background(Circle().fill(unseen ? DropTheme.blue : DropTheme.silver))
            .shadow(color: unseen ? .clear : Color(red: 80/255, green: 96/255, blue: 118/255).opacity(0.4), radius: 1.5, y: 1)
    }
}

struct DropThumb: View {
    var url: URL?
    var body: some View {
        AsyncImage(url: url) { phase in
            if let image = phase.image {
                image.resizable().scaledToFill()
            } else {
                DropTheme.wash
            }
        }
    }
}

struct RingLabel: View {
    var text: String
    /// A4: under the circles the seal shows and the plan badge doesn't —
    /// the label is only as wide as the ring, and two badges would leave no
    /// room for the name.
    var isVerified = false

    var body: some View {
        if isVerified {
            NameWithBadges(text: text,
                           isVerified: true,
                           nameFont: .system(11, .medium),
                           color: DropTheme.ink,
                           showPlan: false)
                .frame(width: DropTheme.ring)
        } else {
            Text(text)
                .font(DropTheme.label)
                .foregroundStyle(DropTheme.ink)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .frame(width: DropTheme.ring)
        }
    }
}
