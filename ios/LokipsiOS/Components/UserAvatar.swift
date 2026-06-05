import SwiftUI

/// Avatar view used everywhere a user image is shown. Renders the AsyncImage
/// in production; falls back to a colored initial-letter circle when the URL
/// is nil or fails to load.
///
/// Nuke (added in P2 via SPM) gives us a much nicer caching layer than
/// AsyncImage. For now we use AsyncImage so the foundation compiles without
/// the dep; the P3+ avatar component will be swapped for `LazyImage`.
struct UserAvatar: View {
    let name: String
    let imageURL: String?
    var size: CGFloat = 40

    var body: some View {
        Group {
            if let url = imageURL.flatMap(URL.init(string:)) {
                AsyncImage(url: url) { phase in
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
        .overlay(Circle().stroke(Color(.separator), lineWidth: 0.5))
    }

    private var fallback: some View {
        let initial = String(name.first ?? "?").uppercased()
        let palette: [Color] = [
            .blue, .green, .orange, .pink, .purple, .red, .teal,
        ]
        // Stable color per name so the same user always gets the same
        // fallback color.
        let color = palette[abs(name.hashValue) % palette.count]
        return ZStack {
            color.opacity(0.18)
            Text(initial)
                .font(.system(size: size * 0.42, weight: .semibold))
                .foregroundStyle(color)
        }
    }
}

#Preview {
    VStack(spacing: 12) {
        UserAvatar(name: "Christy Flatley", imageURL: nil, size: 56)
        UserAvatar(name: "alex_johnson", imageURL: nil)
        UserAvatar(name: "L", imageURL: nil, size: 28)
    }
    .padding()
}
