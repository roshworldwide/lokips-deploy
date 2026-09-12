import SwiftUI

/// Avatar view used everywhere a user image is shown. Renders the image via
/// `CachedImage` (Nuke-backed, memory + disk cached — avatars must NOT
/// re-download on every page switch); falls back to a colored initial-letter
/// circle when the URL is nil or fails to load.
struct UserAvatar: View {
    let name: String
    let imageURL: String?
    var size: CGFloat = 40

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

#Preview {
    VStack(spacing: 12) {
        UserAvatar(name: "Christy Flatley", imageURL: nil, size: 56)
        UserAvatar(name: "alex_johnson", imageURL: nil)
        UserAvatar(name: "L", imageURL: nil, size: 28)
    }
    .padding()
}
