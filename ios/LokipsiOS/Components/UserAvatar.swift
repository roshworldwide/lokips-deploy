import SwiftUI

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
        let palette: [Color] = [
            Color(hex: 0x1D9BF0),
            Color(hex: 0x00BA7C),
            Color(hex: 0xFF7A00),
            Color(hex: 0xF91880),
            Color(hex: 0x7856FF),
            Color(hex: 0xF4212E),
            Color(hex: 0x00B5C9),
        ]
        let color = palette[abs(Int(javaHash(name))) % palette.count]
        return ZStack {
            color.opacity(0.18)
            Text(initial)
                .font(.system(size: size * 0.42, weight: .semibold))
                .foregroundStyle(color)
        }
    }
}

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
