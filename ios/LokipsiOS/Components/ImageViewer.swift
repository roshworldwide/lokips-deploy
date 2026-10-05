import Nuke
import SwiftUI

/// What `ImageViewer` shows — drives `.fullScreenCover(item:)`.
struct ImageViewerItem: Identifiable, Hashable {
    let id = UUID()
    let url: URL
}

/// A photo full screen, as Instagram's DMs open one (Blank 67 B8): on black,
/// pinch or double-tap to zoom, drag to look around a zoomed photo, and swipe
/// down — or the close button — to dismiss. Present it with
/// `.fullScreenCover(item:)`; it loads through the app's image pipeline, so a
/// photo already on screen opens at once.
struct ImageViewer: View {
    let url: URL

    @Environment(\.dismiss) private var dismiss
    @State private var image: UIImage?
    @State private var failed = false
    @State private var scale: CGFloat = 1
    @State private var baseScale: CGFloat = 1
    @State private var offset: CGSize = .zero
    @State private var baseOffset: CGSize = .zero
    /// The swipe-down to dismiss, while the photo isn't zoomed.
    @State private var dismissDrag: CGFloat = 0

    private static let maxScale: CGFloat = 5
    private static let doubleTapScale: CGFloat = 2.5
    private static let dismissDistance: CGFloat = 120

    var body: some View {
        ZStack {
            Color.black
                .opacity(1 - min(dismissDrag / 400, 0.6))
                .ignoresSafeArea()
            content
            closeButton
        }
        .statusBarHidden()
        .task(id: url) { await load() }
    }

    @ViewBuilder
    private var content: some View {
        if let image {
            Image(uiImage: image)
                .resizable()
                .scaledToFit()
                .scaleEffect(scale)
                .offset(x: offset.width, y: offset.height + dismissDrag)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .contentShape(Rectangle())
                .gesture(zoom.simultaneously(with: drag))
                .onTapGesture(count: 2) { toggleZoom() }
                .accessibilityElement()
                .accessibilityLabel("Photo")
                .accessibilityAddTraits(.isImage)
                .accessibilityIdentifier("image-viewer-photo")
        } else if failed {
            VStack(spacing: 10) {
                Image(systemName: "exclamationmark.triangle")
                    .font(.system(size: 28))
                Text("Couldn't load this photo")
                    .font(LokipsFont.sans(15, .semibold))
            }
            .foregroundStyle(.white.opacity(0.8))
        } else {
            ProgressView().tint(.white)
        }
    }

    private var closeButton: some View {
        VStack {
            HStack {
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 40, height: 40)
                        .background(Circle().fill(Color.white.opacity(0.18)))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Close")
                .accessibilityIdentifier("image-viewer-close")
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            Spacer()
        }
        .opacity(dismissDrag > 0 ? 0 : 1)
    }

    private var zoom: some Gesture {
        MagnifyGesture()
            .onChanged { value in
                scale = min(max(baseScale * value.magnification, 1), Self.maxScale)
            }
            .onEnded { _ in
                if scale <= 1.01 {
                    withAnimation(.spring(duration: 0.25)) { resetZoom() }
                } else {
                    baseScale = scale
                }
            }
    }

    /// Zoomed: pans the photo. At 1×: a downward swipe that dismisses past
    /// `dismissDistance` and springs back short of it.
    private var drag: some Gesture {
        DragGesture()
            .onChanged { value in
                if scale > 1.01 {
                    offset = CGSize(width: baseOffset.width + value.translation.width,
                                    height: baseOffset.height + value.translation.height)
                } else {
                    dismissDrag = max(0, value.translation.height)
                }
            }
            .onEnded { value in
                if scale > 1.01 {
                    baseOffset = offset
                } else if value.translation.height > Self.dismissDistance
                            || value.predictedEndTranslation.height > Self.dismissDistance * 2.5 {
                    dismiss()
                } else {
                    withAnimation(.spring(duration: 0.25)) { dismissDrag = 0 }
                }
            }
    }

    private func toggleZoom() {
        withAnimation(.spring(duration: 0.3)) {
            if scale > 1.01 {
                resetZoom()
            } else {
                scale = Self.doubleTapScale
                baseScale = Self.doubleTapScale
            }
        }
    }

    private func resetZoom() {
        scale = 1
        baseScale = 1
        offset = .zero
        baseOffset = .zero
    }

    private func load() async {
        _ = LokipsImagePipeline.setup
        if let hit = ImagePipeline.shared.cache[url] {
            image = hit.image
            return
        }
        do {
            image = try await ImagePipeline.shared.image(for: url)
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}
