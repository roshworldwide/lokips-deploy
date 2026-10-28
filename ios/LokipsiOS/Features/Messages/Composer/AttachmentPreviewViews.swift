import AVKit
import SwiftUI

/// What the camera shows after a capture (A5): the photo full screen or the
/// video playing on loop, a caption field, and the send circle.
struct CapturePreviewView: View {

    let attachment: PendingAttachment
    let recipientFirstName: String
    /// The 720p export hasn't finished — Send waits for it.
    let isPreparing: Bool
    let onRetake: () -> Void
    let onDiscard: () -> Void
    let onSend: (String) -> Void

    @State private var caption = ""
    @State private var discardShown = false
    @FocusState private var captionFocused: Bool

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            AttachmentMedia(attachment: attachment, loops: true)
                .ignoresSafeArea()

            VStack {
                HStack {
                    Button { discardShown = true } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
                    }
                    .accessibilityLabel(MessagesCopy.discard)
                    Spacer()
                    Button(MessagesCopy.retake) { onRetake() }
                        .font(LokipsFont.sans(16, .semibold))
                        .foregroundStyle(.white)
                }
                Spacer()
                AttachmentSendRow(
                    caption: $caption,
                    captionFocused: $captionFocused,
                    recipientFirstName: recipientFirstName,
                    isPreparing: isPreparing,
                    onSend: { onSend(caption) }
                )
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        }
        .confirmationDialog(
            attachment.isVideo ? MessagesCopy.discardVideoTitle : MessagesCopy.discardPhotoTitle,
            isPresented: $discardShown,
            titleVisibility: .visible
        ) {
            Button(MessagesCopy.discard, role: .destructive) { onDiscard() }
            Button(MessagesCopy.keep, role: .cancel) {}
        }
    }
}

/// What the plus sheet's Photo and Video show after picking (A6): the items in
/// a pager, thumbnails along the bottom with a remove on each, one caption
/// field and the send circle. Each item is sent as its own message, in order;
/// the caption goes with the first.
struct PickedMediaPreviewView: View {

    @Binding var attachments: [PendingAttachment]
    let recipientFirstName: String
    let onSend: (String) -> Void
    let onCancel: () -> Void

    @State private var index = 0
    @State private var caption = ""
    @FocusState private var captionFocused: Bool

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            TabView(selection: $index) {
                ForEach(Array(attachments.enumerated()), id: \.element.id) { offset, attachment in
                    AttachmentMedia(attachment: attachment, loops: false)
                        .tag(offset)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .ignoresSafeArea()

            VStack {
                HStack {
                    Button { onCancel() } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
                    }
                    .accessibilityLabel(MessagesCopy.cancel)
                    Spacer()
                    Text("\(min(index + 1, attachments.count)) / \(attachments.count)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.white.opacity(0.8))
                }
                Spacer()
                if attachments.count > 1 {
                    thumbnailStrip
                }
                AttachmentSendRow(
                    caption: $caption,
                    captionFocused: $captionFocused,
                    recipientFirstName: recipientFirstName,
                    isPreparing: false,
                    onSend: { onSend(caption) }
                )
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        }
    }

    private var thumbnailStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Array(attachments.enumerated()), id: \.element.id) { offset, attachment in
                    ZStack(alignment: .topTrailing) {
                        thumbnail(attachment)
                            .frame(width: 56, height: 56)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(offset == index ? Color.white : Color.clear, lineWidth: 2)
                            )
                            .onTapGesture { index = offset }
                        Button { remove(at: offset) } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.system(size: 16))
                                .foregroundStyle(.white, Color.black.opacity(0.6))
                        }
                        .buttonStyle(.plain)
                        .offset(x: 5, y: -5)
                        .accessibilityLabel("Remove item \(offset + 1)")
                    }
                    .padding(.top, 6)
                }
            }
            .padding(.horizontal, 4)
        }
        .frame(height: 70)
    }

    @ViewBuilder
    private func thumbnail(_ attachment: PendingAttachment) -> some View {
        if let preview = attachment.preview {
            Image(uiImage: preview).resizable().scaledToFill()
        } else {
            Rectangle().fill(Color.lokipsHover)
        }
    }

    private func remove(at offset: Int) {
        guard attachments.indices.contains(offset) else { return }
        OutgoingMessageFiles.remove(attachments[offset].url)
        attachments.remove(at: offset)
        if attachments.isEmpty {
            onCancel()
        } else {
            index = min(index, attachments.count - 1)
        }
    }
}

/// The caption field and the blue send circle, with "To {first name}" above it.
struct AttachmentSendRow: View {
    @Binding var caption: String
    @FocusState.Binding var captionFocused: Bool
    let recipientFirstName: String
    let isPreparing: Bool
    let onSend: () -> Void

    var body: some View {
        HStack(alignment: .bottom, spacing: 10) {
            TextField(MessagesCopy.addACaption, text: $caption, axis: .vertical)
                .lineLimit(1...4)
                .font(LokipsFont.sans(15))
                .foregroundStyle(.white)
                .focused($captionFocused)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(Color.white.opacity(0.14))
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .accessibilityLabel(MessagesCopy.addACaption)

            VStack(spacing: 4) {
                Text(MessagesCopy.recipient(recipientFirstName))
                    .font(LokipsFont.sans(11))
                    .foregroundStyle(.white.opacity(0.8))
                    .lineLimit(1)
                Button(action: onSend) {
                    Circle()
                        .fill(Color.lokipsBlue)
                        .frame(width: 48, height: 48)
                        .overlay {
                            if isPreparing {
                                ProgressView().tint(.white)
                            } else {
                                Image(systemName: "paperplane.fill")
                                    .font(.system(size: 18))
                                    .foregroundStyle(.white)
                            }
                        }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(MessagesCopy.send)
                .accessibilityIdentifier("attachment-send")
            }
        }
    }
}

/// A photo, or a video playing in place.
struct AttachmentMedia: View {
    let attachment: PendingAttachment
    let loops: Bool

    @State private var player: AVPlayer?

    var body: some View {
        Group {
            if attachment.isVideo {
                VideoPlayer(player: player)
                    .onAppear { startVideo() }
                    .onDisappear { player?.pause(); player = nil }
            } else if let preview = attachment.preview {
                Image(uiImage: preview)
                    .resizable()
                    .scaledToFit()
            } else {
                Color.black
            }
        }
        .accessibilityLabel(attachment.isVideo ? "Video preview" : "Photo preview")
    }

    private func startVideo() {
        let item = AVPlayerItem(url: attachment.url)
        let player = AVPlayer(playerItem: item)
        self.player = player
        player.play()
        guard loops else { return }
        NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
        ) { _ in
            player.seek(to: .zero)
            player.play()
        }
    }
}
