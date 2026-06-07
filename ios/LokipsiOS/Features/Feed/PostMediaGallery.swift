import SwiftUI

/// Renders a post's media (web parity with the multi-image layout in
/// `SinglePostPage`): a single image, a swipeable carousel with a 1/N counter
/// for multiple images, or a video play-placeholder (tap the card to open the
/// real player).
struct PostMediaGallery: View {
    let media: [String]
    let isVideo: Bool
    @State private var index = 0

    var body: some View {
        if isVideo, let first = media.first {
            videoPlaceholder(first)
        } else if media.count == 1 {
            imageCell(media[0])
                .aspectRatio(contentMode: .fit)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
                .padding(.horizontal, 16)
        } else if media.count > 1 {
            carousel
        }
    }

    private var carousel: some View {
        ZStack(alignment: .topTrailing) {
            TabView(selection: $index) {
                ForEach(Array(media.enumerated()), id: \.offset) { i, m in
                    imageCell(m).clipped().tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .aspectRatio(4 / 3, contentMode: .fit)

            Text("\(index + 1)/\(media.count)")
                .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.white)
                .padding(.horizontal, 8).padding(.vertical, 3)
                .background(.black.opacity(0.55)).clipShape(Capsule())
                .padding(10)
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
        .padding(.horizontal, 16)
    }

    private func imageCell(_ s: String) -> some View {
        AsyncImage(url: URL(string: s)) { phase in
            switch phase {
            case .success(let img): img.resizable().scaledToFill()
            default: Color.lokipsHover
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func videoPlaceholder(_ s: String) -> some View {
        ZStack {
            Color.black
            Image(systemName: "play.circle.fill").font(.system(size: 48)).foregroundStyle(.white)
        }
        .aspectRatio(16 / 9, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .padding(.horizontal, 16)
    }
}
