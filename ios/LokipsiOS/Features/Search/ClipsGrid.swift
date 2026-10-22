import AVFoundation
import SwiftUI

/// Instagram-style grid of clips (client spec Blank 65): Search → Clips, and
/// the search results' Clips tab. Three 9:16 tiles a row, each showing the
/// clip's first frame, a clip badge and its view count. A tap opens the Clips
/// player on that clip — it plays, and scrolling carries on through the Clips
/// stream as in the Clips section.
struct ClipsGrid: View {
    let clips: [Post]
    var onOpen: (Post) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 3)

    var body: some View {
        LazyVGrid(columns: columns, spacing: 2) {
            ForEach(clips) { post in
                Button { onOpen(post) } label: { tile(post) }
                    .buttonStyle(.plain)
                    .accessibilityLabel(post.content.isEmpty ? "Play clip" : "Play clip: \(post.content.prefix(80))")
                    .accessibilityValue("\(ClipCount.short(post.impressions)) views")
                    .accessibilityIdentifier("clip-tile")
            }
        }
    }

    private func tile(_ post: Post) -> some View {
        Color.black
            .aspectRatio(9.0 / 16.0, contentMode: .fit)
            .overlay { ClipThumbnail(url: post.heroMediaURL) }
            .overlay(alignment: .topTrailing) {
                // The same Clips icon as the lower nav bar and the sidebar (Blank 70).
                Image("NavVideos")
                    .renderingMode(.template)
                    .resizable()
                    .frame(width: 18, height: 18)
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.45), radius: 2)
                    .padding(7)
            }
            .overlay(alignment: .bottomLeading) {
                Text(ClipCount.short(post.impressions))
                    .font(LokipsFont.sans(12, .semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 7)
                    .padding(.top, 20)
                    .padding(.bottom, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .top, endPoint: .bottom))
            }
            .clipped()
            .contentShape(Rectangle())
    }
}

/// A clip's first frame, read from the video itself (there are no poster
/// images server-side) and kept for the session.
struct ClipThumbnail: View {
    let url: URL?
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            // A frame Search read ahead shows on the tile's first draw.
            if let image = image ?? url.flatMap({ ClipFrames.shared.cached($0) }) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Image(systemName: "play.fill")
                    .font(.system(size: 20))
                    .foregroundStyle(.white.opacity(0.7))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task(id: url) {
            guard let url else { return }
            image = await ClipFrames.shared.frame(for: url)
        }
    }
}

/// First-frame cache for clip tiles: one small image per video URL, the most
/// recent 150 kept. Search reads a set's frames ahead (`prefetch`) when it
/// opens, so the Clips section shows its tiles at once.
@MainActor
final class ClipFrames {
    static let shared = ClipFrames()
    private var cache: [URL: UIImage] = [:]
    private var order: [URL] = []
    /// Frames being read now: a tile and the prefetch share one read.
    private var inFlight: [URL: Task<UIImage?, Never>] = [:]

    /// A frame already read, without waiting.
    func cached(_ url: URL) -> UIImage? { cache[url] }

    func frame(for url: URL) async -> UIImage? {
        if let hit = cache[url] { return hit }
        if let running = inFlight[url] { return await running.value }
        let read = Task { await Self.readFrame(url) }
        inFlight[url] = read
        let image = await read.value
        inFlight[url] = nil
        if let image {
            cache[url] = image
            order.append(url)
            if order.count > 150 { cache[order.removeFirst()] = nil }
        }
        return image
    }

    /// Reads the frames of `urls` before their tiles ask, six at a time, in
    /// order, so the grid's top rows come first.
    func prefetch(_ urls: [URL]) async {
        await withTaskGroup(of: Void.self) { group in
            var next = 0
            for url in urls.prefix(6) {
                group.addTask { _ = await self.frame(for: url) }
                next += 1
            }
            while await group.next() != nil, next < urls.count {
                let url = urls[next]
                group.addTask { _ = await self.frame(for: url) }
                next += 1
            }
        }
    }

    nonisolated private static func readFrame(_ url: URL) async -> UIImage? {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 360, height: 640)
        guard let frame = try? await generator.image(at: CMTime(seconds: 0.1, preferredTimescale: 600)).image else {
            return nil
        }
        return UIImage(cgImage: frame)
    }
}

enum ClipCount {
    /// 999 · 8.1K · 12.4K · 248K · 1.2M — the grid's view counts.
    static func short(_ n: Int) -> String {
        let n = max(0, n)
        if n < 1_000 { return "\(n)" }
        if n < 1_000_000 { return trim(Double(n) / 1_000) + "K" }
        return trim(Double(n) / 1_000_000) + "M"
    }

    private static func trim(_ value: Double) -> String {
        if value >= 100 { return String(Int(value)) }
        let tenths = Int(value * 10)
        return tenths % 10 == 0 ? String(tenths / 10) : String(format: "%d.%d", tenths / 10, tenths % 10)
    }
}

extension NavigationPath {
    /// Opens the Clips player on `post`: the player starts with it, then the
    /// usual stream (the same latch the feed and post pages use).
    mutating func openClip(_ post: Post) {
        NotificationCenter.default.post(name: .lokipsOpenVideos, object: nil, userInfo: ["postId": post.id])
        append(MoreRoute.videos)
    }
}
