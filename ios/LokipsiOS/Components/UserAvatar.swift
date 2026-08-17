import SwiftUI

/// Avatar view used everywhere a user image is shown. Renders the image via
/// `CachedImage` (Nuke-backed, memory + disk cached — avatars must NOT
/// re-download on every page switch); falls back to a colored initial-letter
/// circle when the URL is nil or fails to load.
///
/// When `ringColor` is non-nil, an inset colored ring is drawn on top of the
/// avatar (image or initials) — the "open to work / hiring" outline that
/// mirrors the web `ring-green-500` / `ring-purple-500` avatar rings (and the
/// Android `UserAvatar` port). Use `workRingColor(openToWork:isHiring:)` to
/// derive the colour from a user's flags. Default nil = no ring, so existing
/// call sites are unaffected.
struct UserAvatar: View {
    let name: String
    let imageURL: String?
    var size: CGFloat = 40
    var ringColor: Color? = nil

    var body: some View {
        Group {
            if let url = imageURL.flatMap(URL.init(string:)) {
                CachedImage(url: url) { phase in
                    switch phase {
                    case .empty, .failure:
                        fallback
                    case .success(let image):
                        image.resizable().scaledToFill()
                    @unknown default:
                        fallback
                    }
                }
            } else {
                fallback
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 0.5))
        .overlay {
            // Colored "open to work / hiring" ring — drawn last so it overlays
            // the image/initials. Inset 1pt with a 2.5pt stroke (Android parity).
            if let ringColor {
                Circle()
                    .stroke(ringColor, lineWidth: 2.5)
                    .padding(1 + 1.25)
            }
        }
    }

    private var fallback: some View {
        let initial = String(name.first ?? "?").uppercased()
        // Brand palette — the same seven hexes, in the same order, as Android
        // `UserAvatar.kt:45-53`.
        let palette: [Color] = [
            Color(hex: 0x1D9BF0), // blue
            Color(hex: 0x00BA7C), // green
            Color(hex: 0xFF7A00), // orange
            Color(hex: 0xF91880), // pink
            Color(hex: 0x7856FF), // purple
            Color(hex: 0xF4212E), // red
            Color(hex: 0x00B5C9), // teal
        ]
        // Stable color per name so the same user always gets the same fallback
        // color. `String.hashValue` can NOT be used here: Swift seeds it
        // randomly per process, so the colour would change on every launch.
        // This reproduces Java's `String.hashCode()` (s[0]*31^(n-1)+…) over the
        // UTF-16 code units, so a user's circle is the same colour on iOS,
        // Android and across launches.
        let color = palette[abs(Int(javaHash(name))) % palette.count]
        return ZStack {
            color.opacity(0.18)
            Text(initial)
                .font(.system(size: size * 0.42, weight: .semibold))
                .foregroundStyle(color)
        }
    }
}

/// Java/Kotlin `String.hashCode()` — `s[0]*31^(n-1) + s[1]*31^(n-2) + … + s[n-1]`
/// over UTF-16 code units, with 32-bit wrapping arithmetic. Language-specified
/// on the JVM, so it is stable across processes and identical to what Android's
/// `UserAvatar` computes for the same name. Widened to `Int` by the caller
/// before `abs`, which keeps `Int32.min` from trapping.
private func javaHash(_ s: String) -> Int32 {
    s.utf16.reduce(Int32(0)) { $0 &* 31 &+ Int32($1) }
}

/// Ring colour for the "open to work / hiring" avatar outline. Mirrors the web
/// avatars (`ring-purple-500` for hiring, `ring-green-500` for open-to-work —
/// hiring takes precedence when both are set) and Android's `workRingColor`.
/// Returns nil when neither applies (no ring).
func workRingColor(openToWork: Bool, isHiring: Bool) -> Color? {
    if isHiring { return Color(hex: 0xA855F7) }   // Tailwind purple-500 — hiring
    if openToWork { return Color(hex: 0x22C55E) } // Tailwind green-500 — open to work
    return nil
}

#Preview {
    VStack(spacing: 12) {
        UserAvatar(name: "Christy Flatley", imageURL: nil, size: 56)
        UserAvatar(name: "alex_johnson", imageURL: nil, ringColor: workRingColor(openToWork: true, isHiring: false))
        UserAvatar(name: "L", imageURL: nil, size: 28, ringColor: workRingColor(openToWork: false, isHiring: true))
    }
    .padding()
}
