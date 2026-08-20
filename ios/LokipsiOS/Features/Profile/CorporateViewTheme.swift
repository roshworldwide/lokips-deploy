import SwiftUI

/// Design tokens lifted verbatim from the Corporate View web app
/// (`corporateview/src/App.tsx`), so the native screen renders the same
/// document with the same visual language rather than a Lokips-app-styled
/// reinterpretation.
///
/// That page is deliberately SINGLE-THEME: every colour in the React source is
/// a fixed hex on a white ground, with no dark variant anywhere. These are
/// therefore fixed `Color(hex:)` values and NOT the app's adaptive
/// `.lokips*` tokens — following the app palette here would produce a screen
/// that matches on iOS dark mode and diverges from the web everywhere else.
enum CV {
    // Surfaces
    static let page       = Color(hex: 0xF7F7F8)   // ground behind the cards
    static let card       = Color(hex: 0xFFFFFF)
    static let cardBorder = Color(hex: 0xE5E5E5)
    static let tileBorder = Color(hex: 0xEBEBEB)   // 1.5px on content cards
    static let statBg     = Color(hex: 0xFAFAFA)
    static let statBorder = Color(hex: 0xE8E8E8)
    static let chipBorder = Color(hex: 0xECECEC)
    static let hairline   = Color(hex: 0xF0F0F0)
    static let divider    = Color(hex: 0xDDDDDD)

    // Type
    static let ink        = Color(hex: 0x111111)
    static let inkStrong  = Color(hex: 0x0A0A0A)
    static let body       = Color(hex: 0x333333)
    static let muted      = Color(hex: 0x777777)
    static let subtle     = Color(hex: 0x888888)
    static let faint      = Color(hex: 0x999999)
    static let ghost      = Color(hex: 0xBBBBBB)

    // Accents
    static let verified   = Color(hex: 0x0095F6)
    static let blue       = Color(hex: 0x1D9BF0)
    static let green      = Color(hex: 0x10B981)
    static let avatarBg   = Color(hex: 0x0F1419)

    /// Uppercase micro-label above a header stat ("CURRENT STATUS", "INDUSTRY").
    static func statLabel(_ text: String) -> some View {
        Text(text.uppercased())
            .font(.system(size: 10, weight: .semibold))
            .tracking(2)
            .foregroundStyle(faint)
    }
}

/// Company logo, mirroring the web's `<CompanyLogo>`: an `img.logo.dev` lookup
/// by company NAME, falling back to the initial letter when the service has no
/// match (the web passes `fallback=404` and swaps in the letter on error).
struct CVCompanyLogo: View {
    let company: String
    let size: CGFloat

    private var url: URL? {
        let token = "pk_OqxESq7ARMu10-u08fX5OA"   // publishable, same as the web build
        guard let name = company.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed),
              !company.isEmpty else { return nil }
        return URL(string: "https://img.logo.dev/name/\(name)?token=\(token)&size=\(Int(size * 2))&retina=true&fallback=404")
    }

    private var letter: String {
        String(company.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased()
    }

    var body: some View {
        CachedImage(url: url) { phase in
            switch phase {
            case .success(let image):
                image.resizable().scaledToFill()
            default:
                ZStack {
                    Color(hex: 0xFAFAFA)
                    Text(letter)
                        .font(.system(size: size * 0.38, weight: .semibold))
                        .foregroundStyle(CV.faint)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(CV.hairline, lineWidth: 2))
        .shadow(color: .black.opacity(0.09), radius: 7, y: 4)
    }
}
