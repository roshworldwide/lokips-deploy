import AVFoundation
import CoreImage
import SwiftUI
import UIKit

/// "Add to your drop" (A2.4): the drop that mentioned you, placed on a
/// gradient as a card you can move, scale and rotate, then posted as a photo
/// drop of your own.
///
/// Public to the app, because Messages presents it from a mention card.
struct DropReshareComposer: View {
    let store: DropsStore
    let dropId: String
    var onClose: () -> Void = {}

    @Environment(\.dismiss) private var dismiss

    @State private var model = ReshareModel()
    @State private var loading = true
    @State private var unavailable = false
    @State private var posting = false
    @State private var error: String?
    @State private var mentionSheet = false
    @State private var discardShown = false

    var body: some View {
        ZStack {
            DropTheme.stage.ignoresSafeArea()
            if loading {
                ProgressView().tint(.white)
            } else if unavailable {
                Text("This drop is no longer available.")
                    .font(.subheadline)
                    .foregroundStyle(.white)
                    .padding(.horizontal, 24)
                    .multilineTextAlignment(.center)
            } else {
                canvas
            }
            header
        }
        .task { await load() }
        .sheet(isPresented: $mentionSheet) {
            MentionSheet(store: store, chosen: Set(model.mentions.map(\.userId))) { person in
                toggle(person)
            }
        }
        .confirmationDialog("Discard this drop?", isPresented: $discardShown, titleVisibility: .visible) {
            Button("Discard", role: .destructive) { close(posted: false) }
            Button("Keep editing", role: .cancel) {}
        }
    }

    // MARK: Pieces

    private var header: some View {
        VStack {
            HStack {
                Button("Close") { attemptClose() }
                    .font(.subheadline.weight(.semibold))
                Spacer()
                Text("Add to your drop").font(.subheadline.weight(.semibold))
                Spacer()
                Button {
                    guard DropsFeatureFlags.mentions else { return }
                    mentionSheet = true
                } label: {
                    Image(systemName: "at").frame(width: 44, height: 44)
                }
                .opacity(DropsFeatureFlags.mentions ? 1 : 0.4)
                .accessibilityLabel("Mention someone")
            }
            .padding(.horizontal, 12)
            .padding(.top, 8)
            .foregroundStyle(.white)
            Spacer()
            if let error {
                Text(error).font(.footnote).foregroundStyle(.white).padding(.bottom, 8)
            }
            if !loading && !unavailable {
                Button { Task { await post() } } label: {
                    HStack(spacing: 8) {
                        if posting { ProgressView().tint(.white) } else { Image(systemName: "arrow.up") }
                        Text("Drop it")
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: 320)
                    .frame(height: 48)
                    .background(DropTheme.blue, in: Capsule())
                }
                .disabled(posting)
                .padding(.bottom, 16)
                .accessibilityIdentifier("reshare-post")
            }
        }
    }

    /// The canvas on screen. The very same view renders the posted image, at
    /// 1080 × 1920, so what is dropped is what was arranged.
    private var canvas: some View {
        GeometryReader { geo in
            let size = canvasSize(in: geo.size)
            ReshareCanvas(model: model, size: size)
                .frame(width: size.width, height: size.height)
                .coordinateSpace(.named(DropCanvas.space))
                .overlay {
                    MentionStickerLayer(
                        mentions: $model.mentions,
                        mediaRect: CGRect(origin: .zero, size: size)
                    )
                }
                .gesture(move(in: size))
                .simultaneousGesture(scaleAndRotate)
                .position(x: geo.size.width / 2, y: geo.size.height / 2)
        }
        .padding(.vertical, 72)
    }

    /// 9:16, as large as fits.
    private func canvasSize(in available: CGSize) -> CGSize {
        let byWidth = CGSize(width: available.width, height: available.width * 16 / 9)
        if byWidth.height <= available.height { return byWidth }
        return CGSize(width: available.height * 9 / 16, height: available.height)
    }

    private func move(in size: CGSize) -> some Gesture {
        DragGesture(coordinateSpace: .named(DropCanvas.space))
            .onChanged { value in
                guard size.width > 0 else { return }
                model.centre = CGPoint(
                    x: min(1, max(0, value.location.x / size.width)),
                    y: min(1, max(0, value.location.y / size.height))
                )
                model.edited = true
            }
    }

    private var scaleAndRotate: some Gesture {
        SimultaneousGesture(
            MagnifyGesture()
                .onChanged { value in
                    model.scale = min(DropRules.reshareScaleRange.upperBound,
                                      max(DropRules.reshareScaleRange.lowerBound,
                                          model.scaleStart * value.magnification))
                    model.edited = true
                }
                .onEnded { _ in model.scaleStart = model.scale },
            RotateGesture()
                .onChanged { value in
                    model.rotation = model.rotationStart + value.rotation.radians
                    model.edited = true
                }
                .onEnded { _ in model.rotationStart = model.rotation }
        )
    }

    // MARK: Loading

    private func load() async {
        loading = true
        defer { loading = false }
        guard let lookup = try? await store.loadDrop(id: dropId), lookup.available else {
            unavailable = true
            await closeAfterPause()
            return
        }
        model.original = lookup.segment
        // The picture first, so the canvas never appears empty and then fills.
        model.image = await ReshareImage.load(for: lookup.segment)
        if model.image == nil {
            unavailable = true
            await closeAfterPause()
            return
        }
        model.avatar = await ReshareImage.avatar(lookup.person?.avatarURL)
        model.background = await ReshareImage.background(for: lookup.segment, image: model.image)
    }

    private func closeAfterPause() async {
        try? await Task.sleep(for: .seconds(2))
        close(posted: false)
    }

    private func toggle(_ person: MentionCandidate) {
        if let index = model.mentions.firstIndex(where: { $0.userId == person.id }) {
            model.mentions.remove(at: index)
            return
        }
        guard model.mentions.count < DropRules.maxMentions else { return }
        model.mentions.append(PlacedMention(
            userId: person.id, handle: person.handle, name: person.name, avatarURL: person.avatarURL
        ))
        model.edited = true
    }

    // MARK: Posting

    @MainActor
    private func post() async {
        guard !posting, let original = model.original else { return }
        posting = true
        defer { posting = false }

        // Ask again: it may have expired, the author may have gone private,
        // or the mention may be gone since the card was tapped.
        guard let fresh = try? await store.loadDrop(id: dropId), fresh.available, fresh.canReshare else {
            unavailable = true
            await closeAfterPause()
            return
        }

        let pixels = CGSize(width: 1080, height: 1920)
        let renderer = ImageRenderer(content:
            ReshareCanvas(model: model, size: pixels)
                .frame(width: pixels.width, height: pixels.height)
        )
        renderer.scale = 1
        guard let jpeg = renderer.uiImage?.jpegData(compressionQuality: 0.85) else {
            error = "This drop couldn't be saved."
            return
        }
        let file = FileManager.default.temporaryDirectory
            .appendingPathComponent("reshare-\(UUID().uuidString).jpg")
        guard (try? jpeg.write(to: file)) != nil else {
            error = "This drop couldn't be saved."
            return
        }
        defer { try? FileManager.default.removeItem(at: file) }

        let meta = DropPostMeta(
            mentions: model.mentions.map(\.placement),
            reshare: ResharePlacement(dropId: original.id, rect: model.normalizedRect,
                                      rotation: model.rotation)
        )
        do {
            // The store's own post path, so the upload banner and the failure
            // wording are the ones Drops already has.
            try await store.post(fileURL: file, kind: .photo, eventId: nil, seconds: 15, meta: meta)
            close(posted: true)
        } catch {
            self.error = "Upload failed. Try again."
        }
    }

    private func attemptClose() {
        if model.edited { discardShown = true } else { close(posted: false) }
    }

    private func close(posted: Bool) {
        if !posted {
            DropsTracking.reshareDiscarded(dropId: dropId, edited: model.edited)
        }
        onClose()
        dismiss()
    }
}

/// Everything the canvas draws, so the screen and the 1080-wide render take
/// exactly the same input.
struct ReshareModel {
    var original: DropSegment?
    var image: UIImage?
    var avatar: UIImage?
    var background: Color = DropTheme.stage
    /// The card's centre, 0 to 1 of the canvas.
    var centre = CGPoint(x: 0.5, y: 0.5)
    var scale: Double = 1
    var scaleStart: Double = 1
    var rotation: Double = 0
    var rotationStart: Double = 0
    var mentions: [PlacedMention] = []
    var edited = false

    /// The card's frame after scaling and before rotation, relative to the
    /// canvas — which is what the server stores and the viewer hit-tests.
    var normalizedRect: NormalizedRect {
        let width = DropRules.reshareCardWidth * scale
        let height = width  // the card is 9:16 inside a 9:16 canvas
        return NormalizedRect(x: centre.x - width / 2, y: centre.y - height / 2,
                              w: width, h: height)
    }
}

/// The reshare picture itself: a gradient, the card, and the author's handle
/// over it. Drawn at whatever size it is given.
struct ReshareCanvas: View {
    let model: ReshareModel
    let size: CGSize

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [model.background, model.background.darkened(0.35)],
                startPoint: .top, endPoint: .bottom
            )
            card
        }
        .frame(width: size.width, height: size.height)
        .clipped()
    }

    private var cardWidth: CGFloat { size.width * DropRules.reshareCardWidth * model.scale }

    private var card: some View {
        let width = cardWidth
        let height = width * 16 / 9
        return ZStack(alignment: .topLeading) {
            if let image = model.image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                DropTheme.wash
            }
            // A scrim, so a handle over a bright photo is still readable.
            LinearGradient(colors: [.black.opacity(0.4), .clear],
                           startPoint: .top, endPoint: .bottom)
                .frame(height: height * 0.18)
            HStack(spacing: width * 0.02) {
                Group {
                    if let avatar = model.avatar {
                        Image(uiImage: avatar).resizable().scaledToFill()
                    } else {
                        Circle().fill(.white.opacity(0.3))
                    }
                }
                .frame(width: width * 0.07, height: width * 0.07)
                .clipShape(Circle())
                NameWithBadges(
                    text: "@\(model.original?.authorHandle ?? "")",
                    isVerified: model.original?.authorIsVerified ?? false,
                    plan: model.original?.authorPlan ?? .free,
                    nameFont: .system(width * 0.04, .semibold),
                    color: .white,
                    overMedia: true
                )
            }
            .padding(width * 0.03)
        }
        .frame(width: width, height: height)
        .clipShape(RoundedRectangle(cornerRadius: width * 0.04, style: .continuous))
        // Relative to the canvas, so the 1080-wide render matches the screen.
        .shadow(color: .black.opacity(0.3), radius: size.width * 0.06, y: size.width * 0.02)
        .rotationEffect(.radians(model.rotation))
        .position(x: size.width * model.centre.x, y: size.height * model.centre.y)
        .accessibilityLabel("Drop by @\(model.original?.authorHandle ?? ""). Opens the drop.")
    }
}

/// Loading the picture, the avatar and the gradient's colour.
enum ReshareImage {

    static func load(for segment: DropSegment) async -> UIImage? {
        if segment.kind == .photo, let image = await data(segment.mediaURL) { return image }
        if let poster = segment.posterURL, let image = await data(poster) { return image }
        return await frame(of: segment)
    }

    static func avatar(_ url: URL?) async -> UIImage? {
        guard let url else { return nil }
        return await data(url)
    }

    /// The media's own colour where the pipeline sent one, otherwise the
    /// average of the picture, and the stage colour when there is neither.
    static func background(for segment: DropSegment, image: UIImage?) async -> Color {
        if let hex = segment.color, let colour = Color(dropHex: hex) { return colour }
        if let image, let average = average(of: image) { return average }
        return DropTheme.stage
    }

    private static func data(_ url: URL) async -> UIImage? {
        guard let (bytes, _) = try? await URLSession.shared.data(from: url) else { return nil }
        return UIImage(data: bytes)
    }

    /// A video's frame at the segment's start. Private media needs the
    /// session's cookies, so they are handed to the asset.
    private static func frame(of segment: DropSegment) async -> UIImage? {
        let cookies = HTTPCookieStorage.shared.cookies(for: segment.mediaURL) ?? []
        let asset = AVURLAsset(url: segment.mediaURL,
                               options: [AVURLAssetHTTPCookiesKey: cookies])
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.requestedTimeToleranceBefore = .zero
        generator.requestedTimeToleranceAfter = .zero
        let time = CMTime(seconds: max(0, segment.start), preferredTimescale: 600)
        guard let cgImage = try? await generator.image(at: time).image else { return nil }
        return UIImage(cgImage: cgImage)
    }

    private static func average(of image: UIImage) -> Color? {
        guard let input = CIImage(image: image) else { return nil }
        let extent = CIVector(x: input.extent.origin.x, y: input.extent.origin.y,
                              z: input.extent.size.width, w: input.extent.size.height)
        guard let filter = CIFilter(name: "CIAreaAverage",
                                    parameters: [kCIInputImageKey: input, kCIInputExtentKey: extent]),
              let output = filter.outputImage else { return nil }
        var pixel = [UInt8](repeating: 0, count: 4)
        CIContext(options: [.workingColorSpace: NSNull()])
            .render(output, toBitmap: &pixel, rowBytes: 4,
                    bounds: CGRect(x: 0, y: 0, width: 1, height: 1),
                    format: .RGBA8, colorSpace: nil)
        return Color(red: Double(pixel[0]) / 255,
                     green: Double(pixel[1]) / 255,
                     blue: Double(pixel[2]) / 255)
    }
}

extension Color {
    /// "#6B4A2E" from the media pipeline.
    init?(dropHex: String) {
        var text = dropHex.trimmingCharacters(in: .whitespaces)
        if text.hasPrefix("#") { text.removeFirst() }
        guard text.count == 6, let value = UInt32(text, radix: 16) else { return nil }
        self.init(hex: value)
    }

    /// The same colour, `amount` of the way to black — the bottom of the
    /// reshare gradient.
    func darkened(_ amount: Double) -> Color {
        let ui = UIColor(self)
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard ui.getRed(&r, green: &g, blue: &b, alpha: &a) else { return self }
        let factor = 1 - amount
        return Color(red: Double(r) * factor, green: Double(g) * factor, blue: Double(b) * factor)
    }
}
