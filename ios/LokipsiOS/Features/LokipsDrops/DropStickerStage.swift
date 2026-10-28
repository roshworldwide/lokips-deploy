import SwiftUI
import UIKit

/// Text and stickers over a drop.
///
/// Display-only in the viewer. In the composer it is the canvas: a tap on an
/// empty spot starts a new text, a tap on a text opens it again, one finger
/// moves a sticker, two scale and rotate it, and while one is dragged a cross
/// sits at the bottom right — let go on it to delete. Every gesture is on this
/// layer, which sits under the composer's controls, so it can never take a
/// tap meant for them.
///
/// Positions are percent of this view's size (the drop's frame), as Android
/// and the server keep them; drags are measured in the composer's canvas
/// space, which is this same frame.
struct DropStickerStage: View {
    @Binding var stickers: [DropSticker]
    var editable = false
    var animate = true
    /// A tap on an empty part of the canvas: start a new text.
    var onTapCanvas: () -> Void = {}
    /// A tap on a text sticker: edit it.
    var onEditText: (DropSticker) -> Void = { _ in }

    @State private var dragging: String?
    @State private var overBin = false
    @State private var pinchStart: (id: String, scale: Double, rotation: Double)?

    private let binSize: CGFloat = 44

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .topLeading) {
                if editable {
                    // The canvas's own tap: under every sticker, so a sticker
                    // takes its own taps first.
                    Color.clear
                        .contentShape(Rectangle())
                        .onTapGesture { onTapCanvas() }
                        .accessibilityHidden(true)
                }
                ForEach(stickers) { sticker in
                    face(sticker, in: geo.size)
                }
                if editable, dragging != nil {
                    bin(in: geo.size)
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
        .allowsHitTesting(editable)
    }

    private func face(_ sticker: DropSticker, in size: CGSize) -> some View {
        DropStickerFace(sticker: sticker, animate: animate)
            .scaleEffect(sticker.scale)
            .rotationEffect(.degrees(sticker.rotation))
            .opacity(dragging == sticker.id && overBin ? 0.4 : 1)
            .position(x: sticker.x / 100 * size.width, y: sticker.y / 100 * size.height)
            .gesture(editable ? move(sticker.id, in: size) : nil)
            .simultaneousGesture(editable ? pinch(sticker.id) : nil)
            .onTapGesture {
                guard editable, sticker.textStyle != nil else { return }
                onEditText(sticker)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(label(sticker))
            .accessibilityIdentifier(sticker.textStyle != nil ? "drops.sticker.text" : "drops.sticker.\(kind(sticker))")
    }

    private func index(_ id: String) -> Int? {
        stickers.firstIndex { $0.id == id }
    }

    private func move(_ id: String, in size: CGSize) -> some Gesture {
        DragGesture(coordinateSpace: .named(DropCanvas.space))
            .onChanged { value in
                guard let i = index(id), size.width > 0, size.height > 0 else { return }
                dragging = id
                stickers[i].x = min(96, max(4, value.location.x / size.width * 100))
                stickers[i].y = min(96, max(4, value.location.y / size.height * 100))
                overBin = binRect(in: size).contains(value.location)
            }
            .onEnded { value in
                if binRect(in: size).contains(value.location) {
                    stickers.removeAll { $0.id == id }
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
                dragging = nil
                overBin = false
            }
    }

    private func pinch(_ id: String) -> some Gesture {
        SimultaneousGesture(MagnifyGesture(), RotateGesture())
            .onChanged { value in
                guard let i = index(id) else { return }
                if pinchStart?.id != id {
                    pinchStart = (id, stickers[i].scale, stickers[i].rotation)
                }
                guard let start = pinchStart else { return }
                if let magnify = value.first {
                    stickers[i].scale = min(2.6, max(0.45, start.scale * magnify.magnification))
                }
                if let rotate = value.second {
                    stickers[i].rotation = DropSticker.degrees(start.rotation + rotate.rotation.degrees)
                }
            }
            .onEnded { _ in pinchStart = nil }
    }

    private func binRect(in size: CGSize) -> CGRect {
        CGRect(x: size.width - binSize - 16, y: size.height - binSize - 16, width: binSize, height: binSize)
    }

    private func bin(in size: CGSize) -> some View {
        let rect = binRect(in: size)
        return Image(systemName: "xmark")
            .font(.system(size: 18, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: binSize, height: binSize)
            .background(Circle().fill(.black.opacity(overBin ? 0.75 : 0.4)))
            .scaleEffect(overBin ? 1.15 : 1)
            .animation(.easeOut(duration: 0.15), value: overBin)
            .position(x: rect.midX, y: rect.midY)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    private func kind(_ sticker: DropSticker) -> String {
        switch sticker.face {
        case .text: return "text"
        case .gif: return "gif"
        case .art: return "art"
        case .giphy: return "giphy"
        case .time: return "time"
        case .hashtag: return "hashtag"
        case .location: return "location"
        case .poll: return "poll"
        case .link: return "link"
        case .mention: return "mention"
        }
    }

    private func label(_ sticker: DropSticker) -> String {
        switch sticker.face {
        case .text(let style): return style.text
        case .gif(_, let title): return "\(title) GIF"
        case .art(let src): return DropArtCatalog.art.first { $0.id == src }?.label ?? "Sticker"
        case .giphy(_, let title, _): return title.isEmpty ? "GIF" : title
        case .time(let label): return label
        case .hashtag(let tag): return "#\(tag)"
        case .location(let name): return name
        case .poll(let question, _): return "Poll: \(question)"
        case .link(_, let label): return "Link: \(label)"
        case .mention(let handle, _): return "@\(handle)"
        }
    }
}
