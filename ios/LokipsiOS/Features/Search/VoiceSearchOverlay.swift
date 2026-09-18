import AVFoundation
import Speech
import SwiftUI

struct VoiceSearchOverlay: View {
    var onSubmit: (String) -> Void
    var onCancel: () -> Void

    @State private var controller = SpeechCaptureController()
    @State private var showDeniedAlert = false
    @State private var pulse = false

    var body: some View {
        ZStack {
            Color.lokipsBackground.ignoresSafeArea()

            VStack(spacing: 0) {
                HStack {
                    Spacer()
                    Button(action: onCancel) {
                        Image(systemName: "xmark")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundStyle(.lokipsMuted)
                            .padding(12)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Cancel voice search")
                }
                .padding(.horizontal, 8)

                Spacer()

                Text(controller.transcript.isEmpty ? "Search Lokips" : controller.transcript)
                    .font(LokipsFont.sans(22, controller.transcript.isEmpty ? .regular : .semibold))
                    .foregroundStyle(controller.transcript.isEmpty ? Color.lokipsMuted : Color.lokipsInk)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)

                Spacer()

                Button {
                    switch controller.state {
                    case .listening:
                        controller.stop()
                    case .denied:
                        showDeniedAlert = true
                    default:
                        Task { await start() }
                    }
                } label: {
                    ZStack {
                        if controller.state == .listening {
                            Circle()
                                .fill(Color.lokipsBlue.opacity(0.25))
                                .frame(width: 110, height: 110)
                                .scaleEffect(pulse ? 1.15 : 0.9)
                                .animation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true), value: pulse)
                        }
                        Circle()
                            .fill(controller.state == .listening ? Color.lokipsBlue : Color.lokipsHover)
                            .frame(width: 84, height: 84)
                        Image(systemName: "mic.fill")
                            .font(.system(size: 32))
                            .foregroundStyle(controller.state == .listening ? Color.white : Color.lokipsMuted)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(controller.state == .listening ? "Stop and search" : "Start voice search")
                .padding(.bottom, 12)

                Text(hint)
                    .font(LokipsFont.sans(13))
                    .foregroundStyle(.lokipsMuted)
                    .padding(.bottom, 48)
            }
        }
        .task { await start() }
        .onChange(of: controller.state) { _, newState in
            if newState == .stopped {
                onSubmit(controller.transcript)
            }
        }
        .onDisappear { controller.cancel() }
        .alert("Voice search unavailable", isPresented: $showDeniedAlert) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Allow microphone and speech recognition access for Lokips in Settings to search by voice.")
        }
    }

    private var hint: String {
        switch controller.state {
        case .listening: return "Listening… tap the mic when you're done"
        case .denied:    return "Voice search needs microphone access"
        default:         return " "
        }
    }

    private func start() async {
        await controller.start()
        if controller.state == .denied {
            showDeniedAlert = true
        }
        pulse = true
    }
}

@MainActor
@Observable
final class SpeechCaptureController {
    enum CaptureState {
        case idle
        case denied
        case listening
        case stopped
    }

    private(set) var state: CaptureState = .idle
    private(set) var transcript: String = ""

    private let audioEngine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private let recognizer = SFSpeechRecognizer()

    func start() async {
        guard state != .listening else { return }
        transcript = ""

        let speechAuthorized = await Self.requestSpeechAuthorization()
        let micAuthorized = await AVAudioApplication.requestRecordPermission()
        guard speechAuthorized, micAuthorized,
              let recognizer, recognizer.isAvailable else {
            state = .denied
            return
        }

        do {
            try startEngine(recognizer)
            state = .listening
        } catch {
            state = .denied
        }
    }

    func stop() {
        guard state == .listening else { return }
        finishEngine()
        state = .stopped
    }

    func cancel() {
        if state == .listening { finishEngine() }
        state = .idle
    }

    private func startEngine(_ recognizer: SFSpeechRecognizer) throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .measurement, options: .duckOthers)
        try session.setActive(true, options: .notifyOthersOnDeactivation)

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        self.request = request

        let box = UncheckedSendableBox(request)
        let inputNode = audioEngine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            box.value.append(buffer)
        }
        audioEngine.prepare()
        try audioEngine.start()

        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let finished = (result?.isFinal ?? false) || error != nil
            Task { @MainActor [weak self] in
                guard let self else { return }
                if let text { self.transcript = text }
                if finished, self.state == .listening {
                    self.finishEngine()
                    self.state = .stopped
                }
            }
        }
    }

    private func finishEngine() {
        audioEngine.stop()
        audioEngine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        task = nil
        request = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private static func requestSpeechAuthorization() async -> Bool {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status == .authorized)
            }
        }
    }
}

private final class UncheckedSendableBox<T>: @unchecked Sendable {
    let value: T
    init(_ value: T) { self.value = value }
}
