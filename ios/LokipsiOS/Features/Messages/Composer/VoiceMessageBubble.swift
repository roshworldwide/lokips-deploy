import SwiftUI

/// The voice bubble (A7): play circle, waveform, duration, speed chip.
///
/// It draws from the numbers in the message, so nothing is downloaded until
/// the play button is tapped.
struct VoiceMessageBubble: View {

    let message: Message
    let isMine: Bool
    /// The chat's voice messages in order, so the next unplayed one follows.
    let thread: [Message]
    let player: VoicePlayer

    private var voice: VoiceInfo { message.voice ?? VoiceInfo() }
    private var isPlaying: Bool { player.isPlaying(message.id) }
    private var progress: Double { player.progress(for: message.id) }
    private var isLoading: Bool { player.loadingMessageId == message.id }
    /// A received voice message that hasn't been listened to.
    private var isUnplayed: Bool { !isMine && !player.isPlayed(message.id) }

    private var foreground: Color { isMine ? .white : .lokipsInk }
    private var track: Color { isMine ? Color.white.opacity(0.35) : .lokipsBorder }

    var body: some View {
        HStack(spacing: 10) {
            playButton

            VStack(alignment: .leading, spacing: 4) {
                waveform
                HStack(spacing: 6) {
                    Text(VoiceInfo.durationLabel(player.remaining(for: message.id,
                                                                  fallback: voice.durationSec)))
                        .font(LokipsFont.mono(11))
                        .monospacedDigit()
                        .foregroundStyle(foreground.opacity(0.8))
                    if isUnplayed {
                        Circle()
                            .fill(Color.lokipsBlue)
                            .frame(width: 6, height: 6)
                    }
                    Spacer(minLength: 0)
                }
            }

            Button { player.cycleRate() } label: {
                Text(player.rateLabel)
                    .font(LokipsFont.sans(11, .semibold))
                    .foregroundStyle(foreground)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(isMine ? Color.white.opacity(0.2) : Color.lokipsBorder.opacity(0.5))
                    .clipShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Playback speed \(player.rateLabel)")
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(width: 250)
        .background(isMine ? Color.lokipsBlue : Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityLabel(
            "Voice message, \(Int(voice.durationSec.rounded())) seconds, \(isUnplayed ? "unplayed" : "played")"
        )
        .accessibilityIdentifier("voice-bubble")
    }

    private var playButton: some View {
        Button { player.toggle(message, inThread: thread) } label: {
            ZStack {
                Circle()
                    .fill(isMine ? Color.white.opacity(0.2) : Color.lokipsSurface)
                    .frame(width: 34, height: 34)
                if isLoading {
                    ProgressView()
                        .scaleEffect(0.6)
                        .tint(foreground)
                } else {
                    Image(systemName: isPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 13))
                        .foregroundStyle(foreground)
                }
            }
        }
        .buttonStyle(.plain)
        .disabled(!voice.isReady)
        .opacity(voice.isReady ? 1 : 0.5)
        .accessibilityLabel(isPlaying ? "Pause" : "Play")
    }

    /// Fills from the left while playing; a drag along it seeks.
    private var waveform: some View {
        WaveformBars(values: voice.waveform, filled: progress,
                     tint: foreground, trackTint: track)
            .frame(height: 26)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { value in
                        guard isPlaying else { return }
                        let width = max(1, value.startLocation.x + value.translation.width)
                        player.seek(message.id, toFraction: min(1, max(0, width / 150)))
                    }
            )
    }
}

/// The file bubble (A8): a type tile, the name cut in the middle, and
/// "size · TYPE". A tap downloads with a ring on the tile, then opens it in
/// the system viewer.
struct FileMessageBubble: View {

    let message: Message
    let isMine: Bool
    let conversationId: String
    /// Opens the downloaded file in Quick Look.
    let onOpen: (URL) -> Void

    @State private var progress: Double = 0
    @State private var downloading = false
    @State private var failure: String?

    private var file: FileInfo { message.file ?? FileInfo() }
    private var foreground: Color { isMine ? .white : .lokipsInk }
    private var secondary: Color { isMine ? Color.white.opacity(0.8) : .lokipsMuted }

    /// While the server is checking it, the bubble says so and can't be opened.
    private var isChecking: Bool { file.scanStatus == .pending && !message.isPending }
    private var isRemoved: Bool { file.scanStatus == .removed }

    var body: some View {
        Button { open() } label: {
            HStack(spacing: 10) {
                tile
                VStack(alignment: .leading, spacing: 2) {
                    Text(file.displayName)
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(foreground)
                        .lineLimit(1)
                    Text(subtitle)
                        .font(LokipsFont.sans(12))
                        .foregroundStyle(isRemoved ? Color.lokipsError : secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(10)
            .frame(width: 250, alignment: .leading)
            .background(isMine ? Color.lokipsBlue : Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isChecking || isRemoved || message.isPending)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("File, \(file.name), \(file.sizeAndType)")
        .accessibilityIdentifier("file-bubble")
    }

    private var subtitle: String {
        if isRemoved { return MessagesCopy.fileRemoved }
        if isChecking { return MessagesCopy.fileChecking }
        if let failure { return failure }
        return file.sizeAndType
    }

    /// One tile style for every type — the extension in capitals over a doc
    /// symbol, never a different colour per type.
    private var tile: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .fill(isMine ? Color.white.opacity(0.18) : Color.lokipsSurface)
                .frame(width: 40, height: 40)
            Image(systemName: "doc")
                .font(.system(size: 22, weight: .light))
                .foregroundStyle(foreground.opacity(0.35))
            Text(file.ext.uppercased().prefix(4))
                .font(LokipsFont.sans(9, .bold))
                .foregroundStyle(foreground)
            if downloading {
                Circle()
                    .trim(from: 0, to: progress)
                    .stroke(foreground, style: StrokeStyle(lineWidth: 2, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .frame(width: 34, height: 34)
            }
        }
    }

    private func open() {
        guard !downloading else { return }
        downloading = true
        failure = nil
        Task {
            let result = await FileAttachments.download(
                conversationId: conversationId,
                messageId: message.id,
                name: file.name,
                progress: { value in Task { @MainActor in progress = value } }
            )
            downloading = false
            progress = 0
            switch result {
            case .success(let url): onOpen(url)
            case .failure(let error): failure = error.message
            }
        }
    }
}

/// A type this build doesn't know, and a GIF while the flag is off (A12).
/// Never a crash, never a blank row.
struct UnsupportedMessageRow: View {
    let message: Message

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(MessagesCopy.unknownType)
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
            if let fallback = message.fallbackText, !fallback.isEmpty {
                Text(fallback)
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsInk)
            }
            Button(MessagesCopy.update) {
                UIApplication.shared.open(AppStoreLinks.listing)
            }
            .font(LokipsFont.sans(13, .semibold))
            .foregroundStyle(.lokipsBlue)
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: 280, alignment: .leading)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("unsupported-message")
    }
}

/// The store page the A12 line's Update opens — the same listing the web app
/// links to (`web/src/seo/home.ts`).
enum AppStoreLinks {
    static let listing = URL(string: "https://apps.apple.com/app/id6795841896")!
}
