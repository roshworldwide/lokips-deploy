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
    var media: PhotosPickerItem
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
    @State private var mentionSheet = false

    var body: some View {
        ZStack(alignment: .top) {
            DropTheme.stage.ignoresSafeArea()
            VStack(spacing: 0) {
                mediaArea
                if fileURL != nil && kind == .photo {
                    Picker("Length", selection: $seconds) {
                        ForEach(DropRules.photoSeconds, id: \.self) { Text("\($0)s").tag($0) }
                    }
                    .pickerStyle(.segmented)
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
            chrome
        }
        .task { await load(media) }
        .sheet(isPresented: $mentionSheet) {
            MentionSheet(store: store, chosen: Set(mentions.map(\.userId))) { person in
                toggle(person)
            }
        }
    }

    /// The photo or video, filling everything above the bottom bar and
    /// running up behind the status bar. Nothing is drawn over it but the two
    /// edge shades.
    @ViewBuilder
    private var mediaArea: some View {
        if let preview {
            // Over a clear view that takes the space offered, so a tall photo
            // can't widen the composer past the screen's edges.
            GeometryReader { geo in
                let media = DropGeometry.mediaRect(
                    mediaSize: preview.size, container: geo.size, fill: true
                )
                Color.clear
                    .overlay { Image(uiImage: preview).resizable().scaledToFill() }
                    .clipped()
                    .overlay { ComposerEdgeShades() }
                    .overlay {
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
    }

    /// Close and the tool rail, both on dark frosted glass so they read over
    /// any media (A3.1). Inside the safe area, over everything else.
    private var chrome: some View {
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
            .accessibilityIdentifier("composer-close")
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
                    }
                }
                .padding(.top, 12)
                .padding(.trailing, 12)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }

    /// Today's tools, in today's order, doing exactly what they did.
    private var tools: [ComposerTool] {
        [
            ComposerTool(
                id: "text", label: "Text",
                icon: AnyView(Text("Aa").font(.system(size: 20, weight: .semibold))),
                action: {}
            ),
            ComposerTool(
                id: "music", label: "Music",
                icon: AnyView(Image(systemName: "music.note")),
                enabled: false, action: {}
            ),
            ComposerTool(
                id: "stickers", label: "Stickers",
                icon: AnyView(Image(systemName: "face.smiling")),
                action: {}
            ),
            ComposerTool(
                id: "mention", label: "Mention",
                icon: AnyView(Image(systemName: "at")),
                enabled: DropsFeatureFlags.mentions,
                action: { mentionSheet = true }
            ),
            ComposerTool(
                id: "more", label: "More",
                icon: AnyView(Image(systemName: "ellipsis")),
                active: more,
                action: { more.toggle() }
            ),
        ]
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
                                 seconds: seconds, meta: meta)
            dismiss()
        } catch {
            self.error = "This drop couldn't be saved."
        }
    }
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
