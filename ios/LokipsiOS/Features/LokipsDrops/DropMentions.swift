import SwiftUI
import UIKit

// MARK: - Geometry

/// Where a sticker sits, in three coordinate systems.
///
/// Positions are stored against **the media**, not the screen (A2.1): 0 to 1
/// across the photo or video frame. The composer shows the media
/// aspect-filled inside whatever room is left between its header and its
/// controls, and the viewer fills it against the whole screen — two different
/// rectangles. Mapping through the media rect is what makes a sticker land in
/// the same place on both, and on the other person's phone.
enum DropGeometry {

    /// The rectangle the media really occupies inside `container`, including
    /// the parts cropped away by a fill (its origin is then negative).
    static func mediaRect(mediaSize: CGSize, container: CGSize, fill: Bool) -> CGRect {
        guard mediaSize.width > 0, mediaSize.height > 0,
              container.width > 0, container.height > 0 else {
            return CGRect(origin: .zero, size: container)
        }
        let scaleX = container.width / mediaSize.width
        let scaleY = container.height / mediaSize.height
        let scale = fill ? max(scaleX, scaleY) : min(scaleX, scaleY)
        let size = CGSize(width: mediaSize.width * scale, height: mediaSize.height * scale)
        return CGRect(
            x: (container.width - size.width) / 2,
            y: (container.height - size.height) / 2,
            width: size.width,
            height: size.height
        )
    }

    /// A stored position → a point in the container's coordinates.
    static func point(x: Double, y: Double, in mediaRect: CGRect) -> CGPoint {
        CGPoint(x: mediaRect.minX + mediaRect.width * x,
                y: mediaRect.minY + mediaRect.height * y)
    }

    /// A point in the container's coordinates → a stored position, clamped so
    /// a sticker's centre can never leave the media.
    static func normalized(_ point: CGPoint, in mediaRect: CGRect) -> (x: Double, y: Double) {
        guard mediaRect.width > 0, mediaRect.height > 0 else { return (0.5, 0.5) }
        let x = (point.x - mediaRect.minX) / mediaRect.width
        let y = (point.y - mediaRect.minY) / mediaRect.height
        return (min(1, max(0, x)), min(1, max(0, y)))
    }

    /// A stored rectangle → the container's coordinates.
    static func rect(_ normalized: NormalizedRect, in mediaRect: CGRect) -> CGRect {
        CGRect(x: mediaRect.minX + mediaRect.width * normalized.x,
               y: mediaRect.minY + mediaRect.height * normalized.y,
               width: mediaRect.width * normalized.w,
               height: mediaRect.height * normalized.h)
    }

    /// Is `point` inside a rectangle that has been rotated about its centre?
    ///
    /// The point is rotated backwards into the rectangle's own space, where
    /// the test is a plain `contains`, with 8 pt of slop so a small sticker
    /// is still comfortable to hit.
    static func hit(_ point: CGPoint, rect: CGRect, rotation: Double, slop: CGFloat = 8) -> Bool {
        let centre = CGPoint(x: rect.midX, y: rect.midY)
        let transform = CGAffineTransform(translationX: centre.x, y: centre.y)
            .rotated(by: -rotation)
            .translatedBy(x: -centre.x, y: -centre.y)
        return rect.insetBy(dx: -slop, dy: -slop).contains(point.applying(transform))
    }
}

// MARK: - The sticker

/// A mention drawn over a drop (A2.1). The same view in the composer and in
/// the viewer, so what you place is exactly what everyone sees.
///
/// Its size follows the **media's** width, not the screen's, so a sticker
/// keeps its proportions wherever the drop is shown.
struct MentionSticker: View {
    let handle: String
    let mediaWidth: CGFloat
    var scale: CGFloat = 1

    var body: some View {
        let size = max(8, mediaWidth * 0.045 * scale)
        Text("@\(handle)")
            .font(.system(size: size, weight: .semibold))
            .foregroundStyle(DropTheme.blue)
            .padding(.horizontal, size * 0.6)
            .padding(.vertical, size * 0.35)
            .background(Capsule().fill(.white.opacity(0.95)))
            .shadow(color: .black.opacity(0.15), radius: 6, y: 2)
            .fixedSize()
    }
}

/// A mention while it is being placed in the composer.
struct PlacedMention: Identifiable, Hashable {
    let id = UUID()
    var userId: String
    var handle: String
    var name: String?
    var avatarURL: URL?
    var x: Double = 0.5
    var y: Double = 0.5
    var scale: Double = 1
    var rotation: Double = 0

    var placement: MentionPlacement {
        MentionPlacement(userId: userId, x: x, y: y, scale: scale, rotation: rotation)
    }
}

// MARK: - Placing them

/// Draws the stickers over a drop being composed and lets them be moved,
/// scaled, rotated and thrown away (A2.1).
///
/// `mediaRect` is where the media really is inside this view, so a sticker
/// placed at the centre of a cropped photo stays at the centre of the photo
/// rather than of the screen.
struct MentionStickerLayer: View {
    @Binding var mentions: [PlacedMention]
    let mediaRect: CGRect
    /// Set while the composer is rendering, so the delete cross and the
    /// gestures are left out of the picture.
    var editable: Bool = true

    @State private var dragging: UUID?
    @State private var dragStart: CGPoint?
    @State private var overBin = false
    @State private var scaleStart: Double = 1
    @State private var rotationStart: Double = 0

    private let binSize: CGFloat = 44

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach($mentions) { $mention in
                sticker($mention)
            }
            if editable, dragging != nil {
                bin
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func sticker(_ mention: Binding<PlacedMention>) -> some View {
        let centre = DropGeometry.point(x: mention.wrappedValue.x, y: mention.wrappedValue.y,
                                        in: mediaRect)
        return MentionSticker(handle: mention.wrappedValue.handle,
                              mediaWidth: mediaRect.width,
                              scale: mention.wrappedValue.scale)
            // No `.scaleEffect`: the scale is already in the font size, so
            // the capsule stays crisp and its measured frame is the real one.
            .rotationEffect(.radians(mention.wrappedValue.rotation))
            .position(centre)
            .opacity(dragging == mention.wrappedValue.id && overBin ? 0.4 : 1)
            .gesture(editable ? moveGesture(mention) : nil)
            .simultaneousGesture(editable ? scaleAndRotate(mention) : nil)
            .accessibilityElement()
            .accessibilityLabel("@\(mention.wrappedValue.handle), mentioned")
    }

    /// Dragging is measured in the canvas's own space, not the sticker's, so
    /// a rotated sticker still follows the finger instead of sliding off at
    /// an angle.
    private func moveGesture(_ mention: Binding<PlacedMention>) -> some Gesture {
        DragGesture(coordinateSpace: .named(DropCanvas.space))
            .onChanged { value in
                dragging = mention.wrappedValue.id
                let position = DropGeometry.normalized(value.location, in: mediaRect)
                mention.wrappedValue.x = position.x
                mention.wrappedValue.y = position.y
                overBin = binRect.contains(value.location)
            }
            .onEnded { value in
                if binRect.contains(value.location) {
                    mentions.removeAll { $0.id == mention.wrappedValue.id }
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
                dragging = nil
                overBin = false
            }
    }

    private func scaleAndRotate(_ mention: Binding<PlacedMention>) -> some Gesture {
        SimultaneousGesture(
            MagnifyGesture()
                .onChanged { value in
                    if scaleStart == 0 { scaleStart = mention.wrappedValue.scale }
                    mention.wrappedValue.scale = min(2.5, max(0.5, scaleStart * value.magnification))
                }
                .onEnded { _ in scaleStart = mention.wrappedValue.scale },
            RotateGesture()
                .onChanged { value in
                    mention.wrappedValue.rotation = rotationStart + value.rotation.radians
                }
                .onEnded { _ in rotationStart = mention.wrappedValue.rotation }
        )
        .onChanged { _ in
            if dragging == nil {
                scaleStart = mention.wrappedValue.scale
                rotationStart = mention.wrappedValue.rotation
            }
        }
    }

    private var binRect: CGRect {
        CGRect(x: mediaRect.maxX - binSize - 16, y: mediaRect.maxY - binSize - 16,
               width: binSize, height: binSize)
    }

    private var bin: some View {
        Image(systemName: "xmark")
            .font(.system(size: 18, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: binSize, height: binSize)
            .background(Circle().fill(.black.opacity(overBin ? 0.75 : 0.4)))
            .scaleEffect(overBin ? 1.15 : 1)
            .animation(.easeOut(duration: 0.15), value: overBin)
            .position(x: binRect.midX, y: binRect.midY)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// The named coordinate space every drop canvas uses, so sticker drags are
/// measured against the canvas rather than the rotated sticker.
enum DropCanvas {
    static let space = "dropCanvas"
}

// MARK: - Choosing people

/// Mention (A2.1): recent people first, then the app's people search.
struct MentionSheet: View {
    let store: DropsStore
    /// Who is already on the drop, so they can be ticked and removed.
    let chosen: Set<String>
    let onPick: (MentionCandidate) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var people: [MentionCandidate] = []
    @State private var limitHit = false
    @State private var loading = true
    @State private var searchTask: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                field
                if limitHit {
                    Text("You can mention up to 10 people in a drop.")
                        .font(.footnote)
                        .foregroundStyle(DropTheme.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                        .padding(.bottom, 8)
                }
                list
            }
            .navigationTitle("Mention")
            .navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .task { await loadSuggestions() }
        .onChange(of: query) { _, text in search(text) }
    }

    private var field: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(DropTheme.muted)
            TextField("Search people", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("mention-search")
        }
        .padding(.horizontal, 12)
        .frame(height: 40)
        .background(DropTheme.wash, in: RoundedRectangle(cornerRadius: 10))
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    @ViewBuilder
    private var list: some View {
        if loading {
            Spacer()
            ProgressView()
            Spacer()
        } else if people.isEmpty {
            Spacer()
            // Before anything is typed there is nothing to have "not found":
            // the suggestions just haven't arrived, or the server has none
            // to give yet (A6).
            Text(query.trimmingCharacters(in: .whitespaces).isEmpty
                 ? "Search for people to mention."
                 : "No people found.")
                .font(.callout)
                .foregroundStyle(DropTheme.muted)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            Spacer()
        } else {
            List(people) { person in
                Button { pick(person) } label: {
                    HStack(spacing: 12) {
                        DropThumb(url: person.avatarURL)
                            .frame(width: 40, height: 40)
                            .clipShape(Circle())
                        VStack(alignment: .leading, spacing: 1) {
                            Text(person.name).font(.callout.weight(.semibold))
                            Text("@\(person.handle)")
                                .font(.footnote)
                                .foregroundStyle(DropTheme.muted)
                        }
                        Spacer()
                        if chosen.contains(person.id) {
                            Image(systemName: "checkmark")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(DropTheme.blue)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .listStyle(.plain)
        }
    }

    private func pick(_ person: MentionCandidate) {
        // Someone already on the drop is being removed, which is never over
        // the limit.
        if !chosen.contains(person.id), chosen.count >= DropRules.maxMentions {
            limitHit = true
            return
        }
        onPick(person)
        dismiss()
    }

    private func loadSuggestions() async {
        loading = true
        people = (try? await store.mentionSuggestions()) ?? []
        loading = false
    }

    /// From one character, 250 ms after the typing stops, and the previous
    /// search is cancelled rather than raced.
    private func search(_ text: String) {
        searchTask?.cancel()
        let term = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !term.isEmpty else {
            searchTask = Task { await loadSuggestions() }
            return
        }
        searchTask = Task {
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
            let found = (try? await store.searchMentions(query: term)) ?? []
            guard !Task.isCancelled else { return }
            people = found
            loading = false
        }
    }
}

// MARK: - Showing them in the viewer

/// The sizes of the stickers currently drawn, measured **before** they are
/// rotated, so a tap can be tested against the real rectangle rather than the
/// bounding box of a rotated one.
struct StickerSizeKey: PreferenceKey {
    static let defaultValue: [String: CGSize] = [:]
    static func reduce(value: inout [String: CGSize], nextValue: () -> [String: CGSize]) {
        value.merge(nextValue()) { _, new in new }
    }
}

/// Draws a drop's mentions over its media in the viewer. Not interactive
/// itself — the viewer owns every tap, so a sticker can't swallow one that
/// should have turned the page.
struct ViewerMentionLayer: View {
    let mentions: [DropMention]
    let mediaRect: CGRect

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(mentions) { mention in
                MentionSticker(handle: mention.handle,
                               mediaWidth: mediaRect.width,
                               scale: mention.scale)
                    .background(
                        GeometryReader { geo in
                            Color.clear.preference(
                                key: StickerSizeKey.self,
                                value: [mention.userId: geo.size]
                            )
                        }
                    )
                    .rotationEffect(.radians(mention.rotation))
                    .position(DropGeometry.point(x: mention.x, y: mention.y, in: mediaRect))
                    .accessibilityElement()
                    .accessibilityLabel("@\(mention.handle), mentioned")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .allowsHitTesting(false)
    }
}

/// Who a tap landed on, and where the chip should appear.
struct DropTapTarget: Equatable {
    enum Kind: String { case mention, reshare }

    let kind: Kind
    let userId: String
    let handle: String
    let avatarURL: URL?
    var isVerified = false
    var plan: SubscriptionTier = .free
    let at: CGPoint
}

/// The chip that appears over the tap (A2.5): avatar, handle, chevron.
struct TagChip: View {
    let handle: String
    let avatarURL: URL?
    var isVerified = false
    var plan: SubscriptionTier = .free
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            HStack(spacing: 8) {
                DropThumb(url: avatarURL)
                    .frame(width: 26, height: 26)
                    .clipShape(Circle())
                NameWithBadges(text: "@\(handle)",
                               isVerified: isVerified,
                               plan: plan,
                               nameFont: .system(15, .semibold),
                               color: .white,
                               overMedia: true)
                Image(systemName: "chevron.right")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.8))
            }
            .padding(.horizontal, 12)
            .frame(height: 40)
            .background(.ultraThinMaterial, in: Capsule())
            .background(Capsule().fill(.black.opacity(0.72)))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("View @\(handle)'s profile")
    }
}

extension DropTapTarget {
    /// Where to draw the chip: 10 above the tap, centred on it, and never
    /// closer than 16 to an edge — flipped below when there is no room.
    static func chipPosition(for point: CGPoint, chip: CGSize, in screen: CGSize) -> CGPoint {
        let halfWidth = chip.width / 2
        let x = min(max(point.x, 16 + halfWidth), screen.width - 16 - halfWidth)
        var y = point.y - 10 - chip.height / 2
        if y - chip.height / 2 < 16 {
            y = point.y + 10 + chip.height / 2
        }
        return CGPoint(x: x, y: min(y, screen.height - 16 - chip.height / 2))
    }
}

/// The pixel size of a drop's media, which is what sticker positions are
/// measured against.
///
/// The viewer draws photos with `AsyncImage`, which never reports a size, so
/// it is read from the image's own header here and remembered. Video asks
/// its player item instead (B4). While it is unknown the media rect falls
/// back to the whole screen, which puts a centred sticker in the centre —
/// close enough for the frame or two before the real size lands.
@MainActor
enum DropMediaSizes {
    private static var sizes: [URL: CGSize] = [:]

    static func known(_ url: URL) -> CGSize? { sizes[url] }

    static func load(_ url: URL) async -> CGSize? {
        if let size = sizes[url] { return size }
        guard let (data, _) = try? await URLSession.shared.data(from: url),
              let image = UIImage(data: data), image.size.width > 0 else { return nil }
        sizes[url] = image.size
        return image.size
    }

    static func remember(_ size: CGSize, for url: URL) {
        guard size.width > 0, size.height > 0 else { return }
        sizes[url] = size
    }
}
