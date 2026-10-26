import AVFoundation
import Foundation
import SwiftUI

/// Records one voice message (A7, B4).
///
/// AAC-LC in an `.m4a`, mono, 44.1 kHz, 64 kbps — about half a megabyte a
/// minute. The levels are read 20 times a second while recording and reduced
/// to `VOICE_WAVEFORM_BARS` numbers on send, so the bubble can draw its
/// waveform on the other phone before a single byte of audio is downloaded.
@MainActor
@Observable
final class VoiceRecorder {

    enum State: Equatable {
        /// Nothing is happening.
        case idle
        /// The finger is still down. **Unreachable since 2026-10-25**: the
        /// bar starts every recording locked, because a tap begins it and
        /// there is no finger to hold. Kept so the state machine still
        /// describes what a hold-to-record bar would do.
        case holding
        /// Slid up: the finger can lift, recording continues.
        case locked
        /// Locked and stopped, ready to play back, resume, delete or send.
        case paused
    }

    /// What `finish()` hands over.
    struct Recording: Sendable {
        let url: URL
        let durationSec: Double
        /// 64 values from 0 to 100.
        let waveform: [Int]
    }

    private(set) var state: State = .idle
    private(set) var elapsed: TimeInterval = 0
    /// Every level read so far, 0 to 100.
    private(set) var samples: [Int] = []
    /// Set when a call, the home gesture or another app took the microphone.
    private(set) var wasInterrupted = false
    /// How far the finger has moved since touch-down, so the bar can show the
    /// "slide to cancel" and lock affordances.
    var dragTranslation: CGSize = .zero

    private var recorder: AVAudioRecorder?
    private var meterTimer: Timer?
    private var previewPlayer: AVAudioPlayer?
    private var fileURL: URL?
    private var interruptionObserver: (any NSObjectProtocol)?

    /// The live row draws the tail of the samples.
    var liveSamples: [Int] { Array(samples.suffix(MessagesConstants.voiceLiveBars)) }

    var isRecording: Bool { state == .holding || state == .locked }
    var isActive: Bool { state != .idle }

    /// "0:07", and red from 9:50 on.
    var elapsedLabel: String { VoiceInfo.durationLabel(elapsed) }
    var isNearCap: Bool { elapsed >= MessagesConstants.voiceWarnFromSec }

    // MARK: Permission

    /// The microphone, asked for the first time the user holds the mic. The
    /// app is iOS 17+, so this is the `AVAudioApplication` API throughout.
    static func requestPermission() async -> Bool {
        await AVAudioApplication.requestRecordPermission()
    }

    static var permissionIsDenied: Bool {
        AVAudioApplication.shared.recordPermission == .denied
    }

    // MARK: Recording

    /// Begins a recording. `locked` starts straight in the locked state, which
    /// is what a tap does with VoiceOver on (B4).
    @discardableResult
    func start(locked: Bool = false) -> Bool {
        guard state == .idle else { return true }
        let url = OutgoingMessageFiles.directory
            .appendingPathComponent("voice-\(UUID().uuidString).m4a")
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: MessagesConstants.voiceSampleRate,
            AVNumberOfChannelsKey: MessagesConstants.voiceChannels,
            AVEncoderBitRateKey: MessagesConstants.voiceBitRate,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
        ]
        do {
            let session = AVAudioSession.sharedInstance()
            // Bluetooth headsets and the speaker. `.allowBluetoothHFP` is the
            // name `.allowBluetooth` was renamed to.
            try session.setCategory(.playAndRecord, mode: .default,
                                    options: [.allowBluetoothHFP, .defaultToSpeaker])
            try session.setActive(true)
            let recorder = try AVAudioRecorder(url: url, settings: settings)
            recorder.isMeteringEnabled = true
            guard recorder.record() else { return false }
            self.recorder = recorder
            self.fileURL = url
        } catch {
            return false
        }
        samples = []
        elapsed = 0
        wasInterrupted = false
        dragTranslation = .zero
        state = locked ? .locked : .holding
        startMetering()
        observeInterruptions()
        return true
    }

    func lock() {
        guard state == .holding else { return }
        state = .locked
    }

    /// Stops recording but keeps the file, so it can be listened to and then
    /// resumed onto the same message.
    func pause() {
        guard isRecording else { return }
        recorder?.pause()
        stopMetering()
        state = .paused
    }

    func resume() {
        guard state == .paused else { return }
        stopPreview()
        guard recorder?.record() == true else { return }
        state = .locked
        startMetering()
    }

    /// Slide left, or the delete button when locked. Nothing is uploaded.
    func cancel() {
        let url = fileURL
        teardown()
        OutgoingMessageFiles.remove(url)
    }

    /// Ends the recording and hands it over — or nil when it was under a
    /// second, which is discarded with the A14 hint.
    func finish() -> Recording? {
        guard let recorder, let url = fileURL else {
            teardown()
            return nil
        }
        let duration = recorder.currentTime > 0 ? recorder.currentTime : elapsed
        recorder.stop()
        let waveform = Self.reduce(samples: samples, toBars: MessagesConstants.voiceWaveformBars)
        teardown()
        guard duration >= MessagesConstants.voiceMinSec else {
            OutgoingMessageFiles.remove(url)
            return nil
        }
        return Recording(url: url, durationSec: duration, waveform: waveform)
    }

    // MARK: Listening back while paused

    private(set) var isPreviewPlaying = false

    func togglePreview() {
        guard state == .paused, let fileURL else { return }
        if isPreviewPlaying {
            stopPreview()
            return
        }
        previewPlayer = try? AVAudioPlayer(contentsOf: fileURL)
        previewPlayer?.play()
        isPreviewPlaying = previewPlayer != nil
    }

    private func stopPreview() {
        previewPlayer?.stop()
        previewPlayer = nil
        isPreviewPlaying = false
    }

    // MARK: Metering

    private func startMetering() {
        stopMetering()
        let interval = 1 / MessagesConstants.voiceMeterHz
        let timer = Timer(timeInterval: interval, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
        RunLoop.main.add(timer, forMode: .common)
        meterTimer = timer
    }

    private func stopMetering() {
        meterTimer?.invalidate()
        meterTimer = nil
    }

    private func tick() {
        guard let recorder, recorder.isRecording else { return }
        recorder.updateMeters()
        samples.append(Self.level(fromDecibels: recorder.averagePower(forChannel: 0)))
        elapsed = recorder.currentTime
        if elapsed >= MessagesConstants.voiceMaxSec {
            // At the cap it stops on its own and stays locked and paused,
            // ready to send.
            state = .locked
            pause()
            ToastCenter.shared.show(MessagesCopy.voiceCapReached)
        }
    }

    /// −50…0 dB mapped to 0…100, anything quieter clamped to 0. Pure maths,
    /// so the tests can call it without the main actor.
    nonisolated static func level(fromDecibels decibels: Float) -> Int {
        let floor = MessagesConstants.voiceSilenceFloorDB
        guard decibels.isFinite else { return 0 }
        let clamped = max(floor, min(0, decibels))
        return Int(((clamped - floor) / -floor * 100).rounded())
    }

    /// Reduces however many samples were taken to exactly `bars` values, by
    /// taking the loudest of each equal slice. Fewer samples than bars are
    /// padded out, so the bubble always gets the same number.
    nonisolated static func reduce(samples: [Int], toBars bars: Int) -> [Int] {
        guard bars > 0 else { return [] }
        guard !samples.isEmpty else { return Array(repeating: 0, count: bars) }
        return (0..<bars).map { index in
            let start = index * samples.count / bars
            let end = max(start + 1, (index + 1) * samples.count / bars)
            return samples[start..<min(end, samples.count)].max() ?? 0
        }
    }

    // MARK: Interruptions

    /// A call, the app going to the background or another app taking the
    /// microphone: stop, keep what was recorded as a locked, paused draft, and
    /// never send on an interruption.
    private func observeInterruptions() {
        guard interruptionObserver == nil else { return }
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            guard raw == AVAudioSession.InterruptionType.began.rawValue else { return }
            Task { @MainActor in self?.interrupt() }
        }
    }

    func interrupt() {
        guard isRecording else { return }
        wasInterrupted = true
        state = .locked
        pause()
    }

    private func teardown() {
        stopMetering()
        stopPreview()
        recorder?.stop()
        recorder = nil
        fileURL = nil
        state = .idle
        elapsed = 0
        samples = []
        dragTranslation = .zero
        wasInterrupted = false
        if let interruptionObserver {
            NotificationCenter.default.removeObserver(interruptionObserver)
        }
        interruptionObserver = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
