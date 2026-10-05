import AVFoundation
import Nuke
import SwiftUI

/// Shapes measured from shared media, by URL, so a card drawn again (the chat
/// polls, a row scrolls back) starts at its real size instead of the neutral
/// placeholder and jumping. The most recent 200.
@MainActor
enum ShareMediaShapes {
    private static var aspects: [String: CGFloat] = [:]
    private static var order: [String] = []

    static func aspect(for url: URL) -> CGFloat? { aspects[url.absoluteString] }

    static func remember(_ aspect: CGFloat, for url: URL) {
        let key = url.absoluteString
        if aspects[key] == nil { order.append(key) }
        aspects[key] = aspect
        if order.count > 200 { aspects[order.removeFirst()] = nil }
    }
}

/// How a `SharedMediaBox` is sized (`ShareMediaSizing`).
enum SharedMediaLayout: Equatable {
    /// The chat's share card: 240 wide.
    case card
    /// The Send screen: this much width, at most 320 tall.
    case preview(availableWidth: CGFloat)
}

/// A shared post's media and nothing else (Blank 67 S2–S4, S9–S12): the
/// photo, or a frame of the clip — read from the video itself, never by
/// handing an .mp4 to the image loader, which can't decode it and drew a grey
/// box — in a box with the media's own shape. The type badge (upper right)
/// and the author's @handle pill (lower right) sit inside the box, so they are
/// always ON the media.
struct SharedMediaBox: View {
    let url: URL
    let isVideo: Bool
    /// The shape from `mediaMeta`, when the server sent it.
    let knownAspect: CGFloat?
    let layout: SharedMediaLayout
    let authorName: String
    let authorHandle: String
    let authorAvatar: String?
    /// The Send preview's player, while it has one: drawn over the still.
    var player: AVPlayer? = nil
    var isPlaying: Bool = false

    @State private var still: UIImage?
    @State private var measuredAspect: CGFloat?

    private var aspect: CGFloat? {
        knownAspect ?? measuredAspect ?? ShareMediaShapes.aspect(for: url)
    }

    private var size: CGSize {
        switch layout {
        case .card:
            return ShareMediaSizing.cardSize(aspect: aspect)
        case .preview(let width):
            return ShareMediaSizing.previewSize(aspect: aspect, availableWidth: width)
        }
    }

    private var isCard: Bool { layout == .card }

    var body: some View {
        let size = size
        ZStack {
            Color.black
            if let still {
                // Fit: the box already has the media's shape, so this fills it
                // edge to edge; only a shape outside 9:16…16:9 shows thin bars.
                Image(uiImage: still).resizable().scaledToFit()
            }
            if let player {
                FeedPlayerLayerView(player: player, background: .clear)
            }
            if isVideo && !isPlaying {
                Image(systemName: "play.fill")
                    .font(.system(size: isCard ? 26 : 30))
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.45), radius: 4)
                    .accessibilityHidden(true)
            }
        }
        .frame(width: size.width, height: size.height)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(alignment: .topTrailing) {
            ShareTypeBadge(isVideo: isVideo, diameter: isCard ? 24 : 26)
                .padding(isCard ? 6 : 8)
        }
        .overlay(alignment: .bottomTrailing) {
            ShareHandlePill(name: authorName, handle: authorHandle, avatar: authorAvatar, compact: isCard)
                .frame(maxWidth: max(size.width - (isCard ? 12 : 16), 0), alignment: .trailing)
                .padding(isCard ? 6 : 8)
        }
        .task(id: url) { await loadStill() }
    }

    private func loadStill() async {
        let image: UIImage?
        if isVideo {
            image = await PosterFrameCache.image(for: url)
        } else {
            image = await Self.photo(url)
        }
        guard !Task.isCancelled, let image else { return }
        still = image
        if let measured = ShareMediaSizing.aspect(of: image.size) {
            ShareMediaShapes.remember(measured, for: url)
            if knownAspect == nil { measuredAspect = measured }
        }
    }

    /// Through the app's image pipeline (`CachedImage` uses the same one), so a
    /// photo the feed already showed comes from its cache.
    private static func photo(_ url: URL) async -> UIImage? {
        _ = LokipsImagePipeline.setup
        if let hit = ImagePipeline.shared.cache[url] { return hit.image }
        return try? await ImagePipeline.shared.image(for: url)
    }
}

/// Upper right on shared media: what it is, in a small dark circle —
/// a video camera for a clip, a landscape picture for a photo.
struct ShareTypeBadge: View {
    let isVideo: Bool
    var diameter: CGFloat = 26

    var body: some View {
        Image(systemName: isVideo ? "video.fill" : "photo.fill")
            .font(.system(size: diameter * 0.44, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: diameter, height: diameter)
            .background(Circle().fill(Color.black.opacity(0.6)))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(isVideo ? "Video" : "Photo")
            .accessibilityIdentifier("share-type-badge")
    }
}

/// Lower right on shared media: the post author's avatar and @handle. An
/// author with no photo gets their initials, as everywhere else.
struct ShareHandlePill: View {
    let name: String
    let handle: String
    let avatar: String?
    var compact: Bool = false

    var body: some View {
        HStack(spacing: compact ? 4 : 5) {
            UserAvatar(name: name.isEmpty ? handle : name, imageURL: avatar, size: compact ? 16 : 18)
                .background(Circle().fill(Color.white))
            Text("@\(handle)")
                .font(LokipsFont.sans(compact ? 11 : 12, .semibold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .truncationMode(.tail)
        }
        .padding(.leading, 3)
        .padding(.trailing, compact ? 7 : 8)
        .padding(.vertical, 3)
        .background(Capsule().fill(Color.black.opacity(0.55)))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("@\(handle)")
        .accessibilityIdentifier("share-handle-pill")
    }
}

/// The share card in a chat (Blank 67 S9–S13): only the media — card height is
/// media height, no caption block — with the play button only on a clip. A
/// text-only post is a compact card of its words; a post the viewer can no
/// longer open says so. The sender's note is not part of the card: the bubble
/// draws it above, as a normal message bubble.
struct SharedPostCard: View {
    let post: Message.SharedPost?
    var onOpen: (Message.SharedPost) -> Void

    static let unavailableText = "This post is no longer available"

    var body: some View {
        if let post {
            if let url = post.firstMediaURL {
                SharedMediaBox(
                    url: url,
                    isVideo: post.isVideo,
                    knownAspect: post.knownAspect,
                    layout: .card,
                    authorName: post.author?.name ?? "",
                    authorHandle: post.author?.username ?? "",
                    authorAvatar: post.author?.avatar
                )
                .contentShape(Rectangle())
                .onTapGesture { onOpen(post) }
                .accessibilityElement(children: .contain)
                .accessibilityLabel(post.isVideo ? "Shared clip" : "Shared post")
                .accessibilityHint(post.isVideo ? "Plays the clip" : "Opens the post")
                .accessibilityAddTraits(.isButton)
                .accessibilityIdentifier("share-card")
            } else {
                textCard(post)
            }
        } else {
            unavailableCard
        }
    }

    /// A text-only post: an excerpt of its words and the author pill.
    private func textCard(_ post: Message.SharedPost) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(post.content.isEmpty ? "Post" : post.content)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.leading)
                .lineLimit(5)
                .frame(maxWidth: .infinity, alignment: .leading)
            HStack {
                Spacer(minLength: 0)
                ShareHandlePill(
                    name: post.author?.name ?? "",
                    handle: post.author?.username ?? "",
                    avatar: post.author?.avatar,
                    compact: true
                )
            }
        }
        .padding(12)
        .frame(width: ShareMediaSizing.cardWidth)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBorder, lineWidth: 0.5))
        .contentShape(Rectangle())
        .onTapGesture { onOpen(post) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Shared post")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("share-card")
    }

    /// Deleted, unpublished, its author gone, or a block either way — the id
    /// stays on the message, so this says so instead of dropping the message,
    /// and a tap explains rather than opening something else.
    private var unavailableCard: some View {
        HStack(spacing: 8) {
            Image(systemName: "eye.slash")
                .font(.system(size: 14))
            Text(Self.unavailableText)
                .font(LokipsFont.sans(13))
                .multilineTextAlignment(.leading)
        }
        .foregroundStyle(.lokipsMuted)
        .padding(12)
        .frame(width: ShareMediaSizing.cardWidth, alignment: .leading)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .contentShape(Rectangle())
        .onTapGesture {
            ToastCenter.shared.show(Self.unavailableText, systemImage: "eye.slash")
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("share-card-unavailable")
    }
}
