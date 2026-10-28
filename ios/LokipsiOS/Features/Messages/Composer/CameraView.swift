import AVFoundation
import PhotosUI
import SwiftUI

/// The live camera (A5). Tapping the camera button opens this straight away —
/// no sheet first.
struct CameraView: View {

    let conversationId: String
    let recipientFirstName: String
    /// What to send: the processed file, whether it is a video, and the
    /// caption typed on the preview screen.
    let onSend: (PendingAttachment, String) -> Void
    /// "Photos", bottom left — the same picker as Photo in the plus sheet.
    let onOpenLibrary: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var engine = CameraEngine()
    @State private var isRunning = false
    @State private var flashOn = false
    @State private var isRecording = false
    @State private var recordedSeconds: TimeInterval = 0
    @State private var hintShown = true
    @State private var zoom: CGFloat = 1
    @State private var zoomAtPinchStart: CGFloat = 1
    @State private var holdTask: Task<Void, Never>?
    @State private var recordingTimer: Timer?
    @State private var captured: PendingAttachment?
    @State private var exporting = false
    @State private var permissionDenied = false
    @State private var micSheetShown = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let captured {
                CapturePreviewView(
                    attachment: captured,
                    recipientFirstName: recipientFirstName,
                    isPreparing: exporting,
                    onRetake: { self.captured = nil },
                    onDiscard: { self.captured = nil; dismiss() },
                    onSend: { caption in
                        onSend(captured, caption)
                        dismiss()
                    }
                )
            } else {
                liveCamera
            }
        }
        .statusBarHidden()
        .task { await open() }
        .onDisappear {
            recordingTimer?.invalidate()
            engine.stop()
        }
        .alert(MessagesCopy.cameraOff, isPresented: $permissionDenied) {
            Button(MessagesCopy.openSettings) { openSettings() }
            Button(MessagesCopy.notNow, role: .cancel) { dismiss() }
        }
        .alert(MessagesCopy.micOff, isPresented: $micSheetShown) {
            Button(MessagesCopy.openSettings) { openSettings() }
            Button(MessagesCopy.notNow, role: .cancel) {}
        }
    }

    // MARK: The live screen

    private var liveCamera: some View {
        ZStack {
            CameraPreviewLayer(session: engine.session)
                .ignoresSafeArea()
                .gesture(pinchToZoom)
                .accessibilityHidden(true)

            VStack {
                topRow
                Spacer()
                if hintShown && !isRecording {
                    Text(MessagesCopy.cameraHint)
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color.black.opacity(0.4))
                        .clipShape(Capsule())
                        .padding(.bottom, 16)
                }
                bottomRow
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .opacity(isRunning ? 1 : 0.2)
    }

    private var topRow: some View {
        HStack {
            Button { dismiss() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
            }
            .accessibilityLabel("Close camera")

            Spacer()

            if isRecording {
                HStack(spacing: 6) {
                    Circle().fill(Color.lokipsError).frame(width: 8, height: 8)
                    Text(timerLabel)
                        .font(LokipsFont.mono(15))
                        .monospacedDigit()
                        .foregroundStyle(.white)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Color.black.opacity(0.4))
                .clipShape(Capsule())
            }

            Spacer()

            Button { toggleFlash() } label: {
                Image(systemName: flashOn ? "bolt.fill" : "bolt.slash")
                    .font(.system(size: 18))
                    .foregroundStyle(.white)
                    .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
            }
            .accessibilityLabel(flashOn ? "Flash on" : "Flash off")
        }
    }

    /// "0:07" while recording, counting down over the last ten seconds.
    private var timerLabel: String {
        let remaining = MessagesConstants.cameraVideoMaxSec - recordedSeconds
        if remaining <= MessagesConstants.cameraCountdownFromSec {
            return VoiceInfo.durationLabel(max(0, remaining))
        }
        return VoiceInfo.durationLabel(recordedSeconds)
    }

    private var bottomRow: some View {
        HStack {
            Button { onOpenLibrary() } label: {
                Image(systemName: "photo.on.rectangle")
                    .font(.system(size: 22))
                    .foregroundStyle(.white)
                    .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
            }
            .accessibilityLabel("Photos")

            Spacer()
            shutter
            Spacer()

            Button { engine.flip { _ in } } label: {
                Image(systemName: "arrow.triangle.2.circlepath")
                    .font(.system(size: 22))
                    .foregroundStyle(.white)
                    .frame(width: MessagesConstants.tapTarget, height: MessagesConstants.tapTarget)
            }
            .accessibilityLabel("Switch camera")
        }
    }

    private var shutter: some View {
        ZStack {
            Circle()
                .stroke(Color.white, lineWidth: 4)
                .frame(width: 76, height: 76)
            // The red ring fills around the shutter while recording.
            Circle()
                .trim(from: 0, to: min(1, recordedSeconds / MessagesConstants.cameraVideoMaxSec))
                .stroke(Color.lokipsError, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .frame(width: 76, height: 76)
                .opacity(isRecording ? 1 : 0)
            Circle()
                .fill(isRecording ? Color.lokipsError : Color.white)
                .frame(width: isRecording ? 34 : 62, height: isRecording ? 34 : 62)
        }
        .animation(.easeOut(duration: 0.15), value: isRecording)
        .contentShape(Circle())
        .gesture(shutterGesture)
        .accessibilityLabel(isRecording ? "Stop recording" : "Take photo")
        .accessibilityHint("Double tap for a photo, or hold to record a video")
        .accessibilityIdentifier("camera-shutter")
    }

    /// Tap for a photo; hold for 300 ms and it becomes a video that records
    /// while the finger is down.
    private var shutterGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { _ in
                guard holdTask == nil, !isRecording else { return }
                holdTask = Task {
                    try? await Task.sleep(for: .seconds(MessagesConstants.cameraHoldToRecordDelay))
                    guard !Task.isCancelled else { return }
                    await startVideo()
                }
            }
            .onEnded { _ in
                let wasHolding = holdTask != nil
                holdTask?.cancel()
                holdTask = nil
                if isRecording {
                    engine.stopRecording()
                } else if wasHolding {
                    takePhoto()
                }
            }
    }

    private var pinchToZoom: some Gesture {
        MagnifyGesture()
            .onChanged { value in
                let factor = max(1, min(zoomAtPinchStart * value.magnification, engine.maxZoom))
                zoom = factor
                engine.setZoom(factor)
            }
            .onEnded { _ in zoomAtPinchStart = zoom }
    }

    // MARK: Actions

    private func open() async {
        MessagesTracking.cameraOpened(conversationId: conversationId)
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            break
        case .notDetermined:
            let granted = await AVCaptureDevice.requestAccess(for: .video)
            await Analytics.shared.track(.mediaPermissionResult, [
                "permission": .string("camera"), "granted": .bool(granted),
            ])
            guard granted else {
                permissionDenied = true
                return
            }
        default:
            permissionDenied = true
            return
        }
        engine.start { started in
            Task { @MainActor in isRunning = started }
        }
    }

    private func toggleFlash() {
        flashOn.toggle()
        if isRecording { engine.setTorch(flashOn) }
    }

    private func takePhoto() {
        engine.capturePhoto(flashOn: flashOn) { data in
            Task { @MainActor in
                guard let data, let jpeg = CapturedMedia.photoJPEG(from: data) else { return }
                hintShown = false
                guard let url = try? OutgoingMessageFiles.write(jpeg, suggestedName: "photo.jpg") else { return }
                captured = PendingAttachment(kind: .photo, url: url, preview: UIImage(data: jpeg))
                MessagesTracking.cameraCaptured(conversationId: conversationId, isVideo: false, duration: 0)
            }
        }
    }

    private func startVideo() async {
        // The microphone is asked for the first time the user holds for video.
        if await AVAudioApplication.requestRecordPermission() {
            engine.addAudioInputIfNeeded()
        } else if VoiceRecorder.permissionIsDenied {
            micSheetShown = true
        }
        if flashOn { engine.setTorch(true) }
        engine.startRecording { url in
            Task { @MainActor in await finishedVideo(url) }
        }
        isRecording = true
        hintShown = false
        recordedSeconds = 0
        startRecordingTimer()
    }

    private func startRecordingTimer() {
        recordingTimer?.invalidate()
        let timer = Timer(timeInterval: 0.1, repeats: true) { _ in
            Task { @MainActor in
                recordedSeconds += 0.1
                if recordedSeconds >= MessagesConstants.cameraVideoMaxSec {
                    engine.stopRecording()
                }
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        recordingTimer = timer
    }

    private func finishedVideo(_ url: URL?) async {
        recordingTimer?.invalidate()
        recordingTimer = nil
        isRecording = false
        engine.setTorch(false)
        guard let url else { return }
        let seconds = await CapturedMedia.duration(of: url)
        MessagesTracking.cameraCaptured(conversationId: conversationId, isVideo: true, duration: seconds)
        // The preview opens straight away on the original; the 720p export
        // runs behind it, and Send waits for it only if it has to.
        var attachment = PendingAttachment(kind: .video, url: url, durationSec: seconds)
        attachment.preview = await CapturedMedia.thumbnail(for: url)
        captured = attachment
        exporting = true
        let exported = await CapturedMedia.export720p(url)
        exporting = false
        guard let exported, captured?.id == attachment.id else { return }
        var swapped = PendingAttachment(kind: .video, url: exported, durationSec: seconds)
        swapped.preview = attachment.preview
        captured = swapped
        try? FileManager.default.removeItem(at: url)
    }

    private func openSettings() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }
}

/// The live preview, `.resizeAspectFill`.
struct CameraPreviewLayer: UIViewRepresentable {
    let session: AVCaptureSession

    func makeUIView(context: Context) -> PreviewView {
        let view = PreviewView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ uiView: PreviewView, context: Context) {}

    final class PreviewView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }
}
