import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// The bar at the bottom of a chat (A3) and the voice recording bar (A7).
///
/// Empty field: plus, the field, camera, and a blue mic circle. With text:
/// camera hides and the mic circle becomes the send circle. Holding the mic
/// turns the left of the bar into the recording controls.
///
/// **Recording is tap to start, tap to send** (2026-10-25, at the app
/// owner's request). There is no hold: a tap on the mic begins recording and
/// the circle becomes a send button, which the next tap uses. Holding does
/// nothing special, and there is no slide-to-cancel — trash and pause are
/// the recording row's own buttons. Don't put a long press or a drag back on
/// this circle; the whole point of the change was that holding a button to
/// talk was the wrong interaction here.
///
/// The trailing circle is still one view in every state, and only the glyph
/// inside it changes.
struct MessageComposerBar: View {

    @Binding var draft: String
    /// Until a message request is accepted, in either direction, only text
    /// can be sent — the one place this app deliberately differs from
    /// WhatsApp (A3).
    var isPendingRequest: Bool
    var otherFirstName: String
    var isSendEnabled: Bool
    var recorder: VoiceRecorder

    var onPlus: () -> Void
    var onCamera: () -> Void
    var onSend: () -> Void
    /// A finished recording, ready to send.
    var onVoice: (VoiceRecorder.Recording) -> Void
    /// A hold or tap that produced nothing — the A14 hint.
    var onVoiceDiscarded: (String) -> Void
    var onMicPermissionDenied: () -> Void

    @State private var cancelTrigger = 0
    @State private var sendTrigger = 0
    @State private var startTrigger = 0

    /// Anything other than spaces and line breaks (`ComposerRules`).
    private var hasText: Bool { ComposerRules.showsSendButton(draft: draft) }

    private var isRecording: Bool { recorder.isActive }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                if isRecording {
                    recordingControls
                } else {
                    idleControls
                }
                // With `messages_voice` off and nothing typed there is
                // nothing for the circle to do, so the bar ends at the
                // camera, as it did before voice existed.
                if hasText || isRecording || MessagesFeatureFlags.voice {
                    trailingCircle
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
        }
        .animation(.easeInOut(duration: MessagesConstants.sendSwapAnimationSec), value: hasText)
        .animation(.easeInOut(duration: 0.2), value: recorder.state)
        .sensoryFeedback(.impact(weight: .light), trigger: startTrigger)
        .sensoryFeedback(.warning, trigger: cancelTrigger)
        .sensoryFeedback(.success, trigger: sendTrigger)
    }

    // MARK: The bar at rest

    @ViewBuilder
    private var idleControls: some View {
        barButton(symbol: "plus", label: "Add attachment", identifier: "composer-plus") {
            if isPendingRequest { showPendingHint() } else { onPlus() }
        }
        .opacity(ComposerRules.attachmentOpacity(isPendingRequest: isPendingRequest))

        TextField(MessagesCopy.fieldPlaceholder, text: $draft, axis: .vertical)
            .lineLimit(1...5)
            .font(LokipsFont.sans(15))
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 20))
            .accessibilityIdentifier("composer-field")

        if !hasText {
            barButton(symbol: "camera", label: "Camera", identifier: "composer-camera") {
                if isPendingRequest { showPendingHint() } else { onCamera() }
            }
            .opacity(ComposerRules.attachmentOpacity(isPendingRequest: isPendingRequest))
            .transition(.opacity)
        }
    }

    // MARK: The bar while recording

    /// Trash, the timer, the live waveform and pause, with the send circle
    /// to their right (that is `trailingCircle`, whose glyph has become a
    /// paper plane).
    @ViewBuilder
    private var recordingControls: some View {
        Button {
            recorder.cancel()
            cancelTrigger += 1
            track(outcome: "deleted", locked: true, duration: recorder.elapsed)
        } label: {
            Image(systemName: "trash")
                .font(.system(size: 17))
                .foregroundStyle(.lokipsError)
                .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Delete recording")
        .accessibilityIdentifier("voice-delete")

        HStack(spacing: 8) {
            if recorder.state == .paused {
                Button { recorder.togglePreview() } label: {
                    Image(systemName: recorder.isPreviewPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 13))
                        .foregroundStyle(.lokipsInk)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(recorder.isPreviewPlaying ? "Pause preview" : "Play preview")
            } else {
                BlinkingDot()
            }

            Text(recorder.elapsedLabel)
                .font(LokipsFont.mono(13))
                .monospacedDigit()
                .foregroundStyle(recorder.isNearCap ? Color.lokipsError : Color.lokipsInk)

            WaveformBars(values: recorder.liveSamples, filled: 0,
                         tint: .lokipsInk, trackTint: .lokipsBorder)
                .frame(height: 22)
                .frame(maxWidth: .infinity)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 20))

        Button {
            if recorder.state == .paused { recorder.resume() } else { recorder.pause() }
        } label: {
            Image(systemName: recorder.state == .paused ? "mic.fill" : "pause.fill")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(recorder.state == .paused ? Color.lokipsInk : Color.lokipsError)
                .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(recorder.state == .paused ? "Resume recording" : "Pause recording")
        .accessibilityIdentifier("voice-pause")
    }

    // MARK: The circle that is always there

    /// Blue circle, white glyph, unchanged in size and colour in every state
    /// — a mic at rest, a paper plane once there is text to send or a
    /// recording to send. It owns the drag gesture in all of them.
    private var trailingCircle: some View {
        Button(action: tapped) {
            Circle()
                .fill(circleIsEnabled ? Color.lokipsBlue : Color.lokipsBorder)
                .frame(width: MessagesConstants.circleButton, height: MessagesConstants.circleButton)
                .overlay(
                    Image(systemName: isRecording || hasText ? "paperplane.fill" : "mic.fill")
                        .font(.system(size: 16, weight: .regular))
                        .foregroundStyle(.white)
                )
                .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .opacity(isPendingRequest && !hasText ? 0.4 : 1)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityIdentifier(isRecording || hasText ? "composer-send" : "composer-mic")
    }

    private var accessibilityLabel: String {
        if isRecording { return "Send voice message" }
        return hasText ? MessagesCopy.send : "Record voice message"
    }

    /// One tap, three meanings, in the order they can apply: send the typed
    /// text, send the recording, or start one.
    private func tapped() {
        if hasText {
            if isSendEnabled { onSend() }
            return
        }
        if isPendingRequest {
            showPendingHint()
            return
        }
        if isRecording {
            finishAndSend()
            return
        }
        Task { await startRecording() }
    }

    private var circleIsEnabled: Bool {
        if isRecording { return true }
        return hasText ? isSendEnabled : true
    }

    // MARK: Recording

    @MainActor
    private func startRecording() async {
        if VoiceRecorder.permissionIsDenied {
            onMicPermissionDenied()
            return
        }
        let granted = await VoiceRecorder.requestPermission()
        await Analytics.shared.track(.mediaPermissionResult, [
            "permission": .string("microphone"), "granted": .bool(granted),
        ])
        guard granted else {
            onMicPermissionDenied()
            return
        }
        // Always parked: nothing is holding it, so trash, pause and send
        // are the only ways out, and all three are on screen.
        guard recorder.start(locked: true) else { return }
        startTrigger += 1
    }

    private func finishAndSend() {
        let seconds = recorder.elapsed
        if let recording = recorder.finish() {
            sendTrigger += 1
            track(outcome: "sent", locked: true, duration: recording.durationSec)
            onVoice(recording)
        } else {
            // Under a second: nothing worth sending. The old hint told
            // people to hold, which is no longer how this works.
            track(outcome: "too_short", locked: true, duration: seconds)
            onVoiceDiscarded(MessagesCopy.voiceTooShort)
        }
    }

    private func showPendingHint() {
        onVoiceDiscarded(MessagesCopy.pendingRequestHint(firstName: otherFirstName))
    }

    private func track(outcome: String, locked: Bool, duration: Double) {
        Task {
            await Analytics.shared.track(.voiceRecordFinished, [
                "outcome": .string(outcome),
                "locked": .bool(locked),
                "duration_bucket": .string(MessagesTracking.voiceDurationBucket(duration)),
            ])
        }
    }

    // MARK: Pieces

    private func barButton(symbol: String, label: String, identifier: String,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 20, weight: .regular))
                .foregroundStyle(.lokipsInk)
                .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityIdentifier(identifier)
    }
}

/// The recording dot.
private struct BlinkingDot: View {
    @State private var on = true

    var body: some View {
        Circle()
            .fill(Color.lokipsError)
            .frame(width: 9, height: 9)
            .opacity(on ? 1 : 0.2)
            .animation(.easeInOut(duration: 0.6).repeatForever(autoreverses: true), value: on)
            .onAppear { on = false }
            .accessibilityHidden(true)
    }
}

/// The shared waveform drawing: the live recording bar and the voice bubble.
struct WaveformBars: View {
    let values: [Int]
    /// 0 to 1 — how much of it is filled, left to right, while playing.
    let filled: Double
    let tint: Color
    let trackTint: Color

    var body: some View {
        GeometryReader { geo in
            let count = max(values.count, 1)
            let spacing: CGFloat = 2
            let width = max(1, (geo.size.width - CGFloat(count - 1) * spacing) / CGFloat(count))
            HStack(alignment: .center, spacing: spacing) {
                ForEach(Array(values.enumerated()), id: \.offset) { index, value in
                    let isFilled = Double(index) / Double(count) < filled
                    Capsule()
                        .fill(isFilled ? tint : trackTint)
                        .frame(width: width,
                               height: max(3, geo.size.height * CGFloat(value) / 100))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
        }
        .accessibilityHidden(true)
    }
}
