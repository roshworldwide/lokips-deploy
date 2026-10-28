import SwiftUI
import PhotosUI
import UIKit
import AVFoundation
import CoreTransferable
import UniformTypeIdentifiers

struct ComposerView: View {
    @Bindable var store: DropsStore
    var eventId: String?
    /// What the system picker returned. This screen is never presented without
    /// it, so there is no "pick something" state of ours to get stuck on.
    private let source: Source
    @Environment(\.dismiss) private var dismiss
    @State private var preview: UIImage?
    @State private var fileURL: URL?
    @State private var kind: DropKind = .photo
    @State private var seconds = 15
    @State private var more = false
    @State private var replyOff = false
    @State private var loading = true
    @State private var error: String?
    /// Mentions being placed on this drop (A2.1). Data, never painted into
    /// the photo: the viewer draws them, so they work on video too and stay
    /// tappable.
    @State private var mentions: [PlacedMention] = []
    /// Text and stickers on this drop: data too, sent as `stickers` and drawn
    /// by every viewer (DropStickers.swift).
    @State private var stickers: [DropSticker] = []
    /// The text editor is open, on a new text (nil draft) or one being changed.
    @State private var editing: TextEdit?
    /// Every sheet the composer shows, from the one `.sheet(item:)` below.
    @State private var sheet: ComposerSheet?
    @State private var note: String?
    @State private var noteTask: Task<Void, Never>?
    /// Measured: the media runs down to the top of the bottom controls.
    @State private var bottomBar: CGFloat = 124

    private enum Source {
        case picked(PhotosPickerItem)
        /// A ready image — only the DEBUG composer tour makes one.
        case image(UIImage)
    }

    enum ComposerSheet: String, Identifiable {
        case stickers, mention
        var id: String { rawValue }
    }

    struct TextEdit: Identifiable {
        let id = UUID()
        let draft: DropSticker?
    }

    init(store: DropsStore, eventId: String?, media: PhotosPickerItem) {
        self.store = store
        self.eventId = eventId
        self.source = .picked(media)
    }

    #if DEBUG
    /// The composer tour's entry (DropsComposerTour.swift): a plain image
    /// drawn at runtime, no picker, no account.
    init(store: DropsStore, eventId: String?, previewImage: UIImage) {
        self.store = store
        self.eventId = eventId
        self.source = .image(previewImage)
    }
    #endif

    /// Bottom to top: the media, the edge shades, the text and sticker layer
    /// (each sticker layer draws its own delete cross over its stickers), then
    /// the controls. The controls are always on top, so nothing on the canvas
    /// can take a tap meant for them; the canvas's own gestures live on the
    /// canvas layer only.
    var body: some View {
        ZStack(alignment: .top) {
            DropTheme.stage.ignoresSafeArea()
            canvas
            // Hidden, not removed, while a text is being edited (the editor
            // has its own Undo/Done and bars where these sit), so the bottom
            // bar keeps its measured height and the media doesn't jump.
            controls
                .opacity(editing == nil ? 1 : 0)
                .allowsHitTesting(editing == nil)
                .accessibilityHidden(editing != nil)
            if let editing {
                DropTextEditor(draft: editing.draft) { finishText($0) }
                    .transition(.opacity)
            }
            if let note {
                ComposerNote(text: note)
                    .padding(.top, 8)
                    .transition(.opacity)
                    .allowsHitTesting(false)
            }
        }
        .task { await load() }
        .sheet(item: $sheet) { which in
            switch which {
            case .stickers:
                DropStickerTray(gifs: { try await store.gifs(query: $0, offset: $1) }) { face in add(face) }
            case .mention:
                MentionSheet(store: store, chosen: Set(mentions.map(\.userId))) { person in
                    toggle(person)
                }
            }
        }
    }

    // MARK: The canvas

    /// The photo or video, filling everything above the bottom controls and
    /// running up behind the status bar, with the shades, text and stickers
    /// over it.
    private var canvas: some View {
        VStack(spacing: 0) {
            if let preview {
                // Over a clear view that takes the space offered, so a tall photo
                // can't widen the composer past the screen's edges.
                GeometryReader { geo in
                    let media = DropGeometry.mediaRect(
                        mediaSize: preview.size, container: geo.size, fill: true
                    )
                    ZStack {
                        Color.clear
                            .overlay { Image(uiImage: preview).resizable().scaledToFill() }
                            .clipped()
                        ComposerEdgeShades()
                        DropStickerStage(
                            stickers: $stickers, editable: true,
                            onTapCanvas: { openText(nil) },
                            onEditText: { openText($0) }
                        )
                        MentionStickerLayer(mentions: $mentions, mediaRect: media)
                    }
                }
                .coordinateSpace(.named(DropCanvas.space))
                .ignoresSafeArea(edges: .top)
            } else {
                // Only while the pick is being read, or for a video whose first
                // frame wouldn't decode.
                Spacer()
                Group { if loading { ProgressView().tint(.white) } }
                    .frame(maxWidth: .infinity)
                    .frame(height: 160)
                    .background(.white.opacity(0.08))
                Spacer()
            }
            Color.clear.frame(height: bottomBar)
        }
    }

    // MARK: The controls

    private var controls: some View {
        VStack(spacing: 0) {
            topRow
            Spacer(minLength: 0)
            bottomControls
                .background {
                    GeometryReader { geo in
                        Color.clear.preference(key: BottomBarHeight.self, value: geo.size.height)
                    }
                }
        }
        .onPreferenceChange(BottomBarHeight.self) { bottomBar = $0 }
    }

    /// Close and the tool rail, both on dark frosted glass so they read over
    /// any media (A3.1). Inside the safe area, over everything else.
    private var topRow: some View {
        HStack(alignment: .top, spacing: 0) {
            Button { dismiss() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(FrostedDark(shape: Circle()))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Close")
            .accessibilityIdentifier("drops.close")
            // Level with the first tool's icon: the panel starts 12 down and
            // pads 10, and that icon is 34 tall, so its centre is 39 below
            // the safe area — 22 more than this button's own half-height.
            .padding(.top, 17)
            .padding(.leading, 12)

            Spacer(minLength: 0)

            if preview != nil {
                VStack(alignment: .trailing, spacing: 10) {
                    ComposerToolPanel(tools: tools)
                    if more {
                        Button(replyOff ? "Reply disabled" : "Disable reply") { replyOff.toggle() }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(DropTheme.ink)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                            .background(.white, in: Capsule())
                            .accessibilityIdentifier("drops.more.reply")
                    }
                }
                .padding(.top, 12)
                .padding(.trailing, 12)
            }
        }
    }

    /// The seconds chooser (photos) and Drop it, under the media.
    private var bottomControls: some View {
        VStack(spacing: 0) {
            if fileURL != nil && kind == .photo {
                DropSecondsChooser(seconds: $seconds, choices: DropRules.photoSeconds)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                    .padding(.bottom, 8)
            }
            if let error { Text(error).font(.footnote).padding(.bottom, 8) }
            Button { Task { await post() } } label: {
                HStack(spacing: 8) {
                    Image(systemName: "arrow.up")
                    Text(eventId == nil ? "Drop it" : "Drop in event")
                }
                .font(.subheadline.weight(.semibold))
                .frame(maxWidth: 320)
                .frame(height: 48)
                .background(DropTheme.blue, in: Capsule())
                .opacity(fileURL == nil ? 0.5 : 1)
            }
            .disabled(fileURL == nil)
            .padding(.bottom, 16)
        }
        .foregroundStyle(.white)
    }

    /// Today's tools, in today's order.
    private var tools: [ComposerTool] {
        [
            ComposerTool(
                id: "text", label: "Text",
                icon: AnyView(Text("Aa").font(.system(size: 20, weight: .semibold))),
                active: editing != nil,
                action: { openText(nil) }
            ),
            ComposerTool(
                id: "music", label: "Music",
                icon: AnyView(Image(systemName: "music.note")),
                enabled: false,
                action: { show("Music is coming soon.") }
            ),
            ComposerTool(
                id: "stickers", label: "Stickers",
                icon: AnyView(StickerIcon(size: 22)),
                active: sheet == .stickers,
                action: { sheet = .stickers }
            ),
            ComposerTool(
                id: "mention", label: "Mention",
                icon: AnyView(Image(systemName: "at")),
                enabled: DropsFeatureFlags.mentions,
                action: {
                    if DropsFeatureFlags.mentions {
                        sheet = .mention
                    } else {
                        show("Mentions are coming soon.")
                    }
                }
            ),
            ComposerTool(
                id: "more", label: "More",
                icon: AnyView(Image(systemName: "ellipsis")),
                active: more,
                action: { more.toggle() }
            ),
        ]
    }

    // MARK: Text, stickers and notes

    private func openText(_ draft: DropSticker?) {
        guard draft != nil || stickers.count < DropSticker.maxCount else {
            show("A drop can hold \(DropSticker.maxCount) texts and stickers.")
            return
        }
        withAnimation(.easeOut(duration: 0.15)) { editing = TextEdit(draft: draft) }
    }

    private func finishText(_ sticker: DropSticker?) {
        if let sticker {
            if let index = stickers.firstIndex(where: { $0.id == sticker.id }) {
                stickers[index] = sticker
            } else if stickers.count < DropSticker.maxCount {
                stickers.append(sticker)
            }
        }
        withAnimation(.easeOut(duration: 0.15)) { editing = nil }
    }

    private func add(_ face: DropSticker.Face) {
        guard stickers.count < DropSticker.maxCount else {
            show("A drop can hold \(DropSticker.maxCount) texts and stickers.")
            return
        }
        stickers.append(DropSticker(face: face))
    }

    /// A short note for 2 seconds, then it fades.
    private func show(_ text: String) {
        noteTask?.cancel()
        withAnimation(.easeOut(duration: 0.15)) { note = text }
        UIAccessibility.post(notification: .announcement, argument: text)
        noteTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(2))
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.3)) { note = nil }
        }
    }

    // MARK: Loading and posting

    private func load() async {
        switch source {
        case .picked(let item):
            await load(item)
        case .image(let image):
            preview = image
            kind = .photo
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
            try? image.jpegData(compressionQuality: 0.9)?.write(to: url)
            fileURL = url
            loading = false
        }
    }

    private func load(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        loading = true
        error = nil
        defer { loading = false }
        // A video: neither URL nor image data loads one from the photo picker.
        // Its first frame is the preview.
        if item.supportedContentTypes.contains(where: { $0.conforms(to: .movie) }),
           let movie = try? await item.loadTransferable(type: PickedMovie.self) {
            fileURL = movie.url
            kind = .video
            let frames = AVAssetImageGenerator(asset: AVURLAsset(url: movie.url))
            frames.appliesPreferredTrackTransform = true
            preview = (try? await frames.image(at: .zero).image).map { UIImage(cgImage: $0) }
            return
        }
        if let url = try? await item.loadTransferable(type: URL.self) {
            fileURL = url
            let ext = url.pathExtension.lowercased()
            kind = ["mp4", "mov", "m4v"].contains(ext) ? .video : .photo
            if kind == .photo, let data = try? Data(contentsOf: url), let image = UIImage(data: data) { preview = image }
        } else if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) {
            preview = image
            kind = .photo
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
            try? image.jpegData(compressionQuality: 0.9)?.write(to: url)
            fileURL = url
        } else {
            // Nothing readable came back — iCloud not downloaded, or a
            // format UIImage won't open. Close and pick again: the composer
            // no longer re-picks from inside itself.
            error = "That file couldn't be opened."
        }
    }

    /// Tapping someone already on the drop takes their sticker off again —
    /// the tick in the sheet is what says who is in.
    private func toggle(_ person: MentionCandidate) {
        if let index = mentions.firstIndex(where: { $0.userId == person.id }) {
            mentions.remove(at: index)
            return
        }
        guard mentions.count < DropRules.maxMentions else { return }
        mentions.append(PlacedMention(
            userId: person.id, handle: person.handle, name: person.name,
            avatarURL: person.avatarURL
        ))
    }

    private func post() async {
        guard let fileURL else { return }
        if let size = try? fileURL.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > DropRules.maxBytes {
            error = "That file is over 200 MB."
            return
        }
        let meta = mentions.isEmpty
            ? nil
            : DropPostMeta(mentions: mentions.map(\.placement), reshare: nil)
        do {
            try await store.post(fileURL: fileURL, kind: kind, eventId: eventId,
                                 seconds: seconds, meta: meta, stickers: stickers)
            dismiss()
        } catch {
            self.error = "This drop couldn't be saved."
        }
    }
}

/// The bottom controls' height, so the media stops where they start.
private struct BottomBarHeight: PreferenceKey {
    static let defaultValue: CGFloat = 124
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

/// A video from the photo picker, copied out of the picker's temporary file.
private struct PickedMovie: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { received in
            let ext = received.file.pathExtension.isEmpty ? "mov" : received.file.pathExtension
            let copy = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
            try FileManager.default.copyItem(at: received.file, to: copy)
            return PickedMovie(url: copy)
        }
    }
}
