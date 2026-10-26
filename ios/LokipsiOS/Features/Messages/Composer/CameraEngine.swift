import AVFoundation
import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// The capture session itself (B3).
///
/// Every piece of session work runs on one private serial queue, because
/// `startRunning()` blocks and reconfiguring from two threads deadlocks. The
/// class is `@unchecked Sendable` and keeps that promise by never touching
/// `session` anywhere but `sessionQueue` — apart from handing it to the
/// preview layer, which AVFoundation allows.
final class CameraEngine: NSObject, @unchecked Sendable {

    let session = AVCaptureSession()

    private let sessionQueue = DispatchQueue(label: "com.lokips.camera.session")
    private let photoOutput = AVCapturePhotoOutput()
    private let movieOutput = AVCaptureMovieFileOutput()
    private var videoInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private var rotationCoordinator: AVCaptureDevice.RotationCoordinator?
    private var rotationObservation: NSKeyValueObservation?

    private var photoDelegate: PhotoCaptureDelegate?
    private var movieDelegate: MovieRecordingDelegate?

    private(set) var position: AVCaptureDevice.Position = .back

    // MARK: Lifecycle

    func start(completion: @escaping @Sendable (Bool) -> Void) {
        sessionQueue.async { [self] in
            if session.inputs.isEmpty {
                guard configure() else {
                    completion(false)
                    return
                }
            }
            if !session.isRunning { session.startRunning() }
            completion(true)
        }
    }

    func stop() {
        sessionQueue.async { [self] in
            if movieOutput.isRecording { movieOutput.stopRecording() }
            if session.isRunning { session.stopRunning() }
        }
    }

    private func configure() -> Bool {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.sessionPreset = .high

        guard let device = Self.camera(at: .back),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input)
        else { return false }
        session.addInput(input)
        videoInput = input
        position = .back

        guard session.canAddOutput(photoOutput) else { return false }
        session.addOutput(photoOutput)
        if let maxDimensions = device.activeFormat.supportedMaxPhotoDimensions.last {
            photoOutput.maxPhotoDimensions = maxDimensions
        }
        if session.canAddOutput(movieOutput) {
            session.addOutput(movieOutput)
            movieOutput.maxRecordedDuration = CMTime(
                seconds: MessagesConstants.cameraVideoMaxSec, preferredTimescale: 600
            )
        }
        startTrackingRotation(for: device)
        return true
    }

    /// iOS 17's rotation coordinator, so captures come out upright whichever
    /// way the phone is held.
    private func startTrackingRotation(for device: AVCaptureDevice) {
        let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: nil)
        rotationCoordinator = coordinator
        applyRotation(coordinator.videoRotationAngleForHorizonLevelCapture)
        rotationObservation = coordinator.observe(
            \.videoRotationAngleForHorizonLevelCapture, options: [.new]
        ) { [weak self] _, change in
            guard let self, let angle = change.newValue else { return }
            sessionQueue.async { self.applyRotation(angle) }
        }
    }

    private func applyRotation(_ angle: CGFloat) {
        for connection in [photoOutput.connection(with: .video), movieOutput.connection(with: .video)] {
            guard let connection, connection.isVideoRotationAngleSupported(angle) else { continue }
            connection.videoRotationAngle = angle
        }
    }

    private static func camera(at position: AVCaptureDevice.Position) -> AVCaptureDevice? {
        AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position)
    }

    // MARK: Microphone

    /// Added only once the microphone permission is granted — the first time
    /// the user holds for video, never at launch.
    func addAudioInputIfNeeded() {
        sessionQueue.async { [self] in
            guard audioInput == nil,
                  let device = AVCaptureDevice.default(for: .audio),
                  let input = try? AVCaptureDeviceInput(device: device)
            else { return }
            session.beginConfiguration()
            if session.canAddInput(input) {
                session.addInput(input)
                audioInput = input
            }
            session.commitConfiguration()
        }
    }

    // MARK: Flip, flash, zoom

    func flip(completion: @escaping @Sendable (AVCaptureDevice.Position) -> Void) {
        sessionQueue.async { [self] in
            let next: AVCaptureDevice.Position = position == .back ? .front : .back
            guard let device = Self.camera(at: next),
                  let input = try? AVCaptureDeviceInput(device: device)
            else {
                completion(position)
                return
            }
            session.beginConfiguration()
            if let videoInput { session.removeInput(videoInput) }
            if session.canAddInput(input) {
                session.addInput(input)
                videoInput = input
                position = next
            } else if let videoInput {
                session.addInput(videoInput)
            }
            session.commitConfiguration()
            startTrackingRotation(for: device)
            completion(position)
        }
    }

    func setTorch(_ on: Bool) {
        sessionQueue.async { [self] in
            guard let device = videoInput?.device, device.hasTorch,
                  (try? device.lockForConfiguration()) != nil else { return }
            device.torchMode = on ? .on : .off
            device.unlockForConfiguration()
        }
    }

    func setZoom(_ factor: CGFloat) {
        sessionQueue.async { [self] in
            guard let device = videoInput?.device,
                  (try? device.lockForConfiguration()) != nil else { return }
            let maximum = min(device.activeFormat.videoMaxZoomFactor, MessagesConstants.cameraMaxZoom)
            device.videoZoomFactor = max(1, min(factor, maximum))
            device.unlockForConfiguration()
        }
    }

    var maxZoom: CGFloat {
        min(videoInput?.device.activeFormat.videoMaxZoomFactor ?? 1, MessagesConstants.cameraMaxZoom)
    }

    // MARK: Capture

    func capturePhoto(flashOn: Bool, completion: @escaping @Sendable (Data?) -> Void) {
        sessionQueue.async { [self] in
            var settings = AVCapturePhotoSettings()
            if let available = photoOutput.availablePhotoCodecTypes.first(where: { $0 == .jpeg }) {
                settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: available])
            }
            settings.maxPhotoDimensions = photoOutput.maxPhotoDimensions
            if photoOutput.supportedFlashModes.contains(flashOn ? .on : .off) {
                settings.flashMode = flashOn ? .on : .off
            }
            let delegate = PhotoCaptureDelegate { [weak self] data in
                self?.photoDelegate = nil
                completion(data)
            }
            photoDelegate = delegate
            photoOutput.capturePhoto(with: settings, delegate: delegate)
        }
    }

    func startRecording(completion: @escaping @Sendable (URL?) -> Void) {
        sessionQueue.async { [self] in
            guard !movieOutput.isRecording else { return }
            let url = FileManager.default.temporaryDirectory
                .appendingPathComponent("camera-\(UUID().uuidString).mov")
            let delegate = MovieRecordingDelegate { [weak self] finished in
                self?.movieDelegate = nil
                completion(finished)
            }
            movieDelegate = delegate
            movieOutput.startRecording(to: url, recordingDelegate: delegate)
        }
    }

    func stopRecording() {
        sessionQueue.async { [self] in
            guard movieOutput.isRecording else { return }
            movieOutput.stopRecording()
        }
    }
}

/// Bridges one photo capture to a closure.
private final class PhotoCaptureDelegate: NSObject, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
    private let completion: @Sendable (Data?) -> Void

    init(completion: @escaping @Sendable (Data?) -> Void) {
        self.completion = completion
    }

    func photoOutput(_ output: AVCapturePhotoOutput,
                     didFinishProcessingPhoto photo: AVCapturePhoto,
                     error: (any Error)?) {
        completion(error == nil ? photo.fileDataRepresentation() : nil)
    }
}

/// Bridges one movie recording to a closure. A recording stopped by the
/// 60 second cap reports an error AVFoundation calls
/// `maximumDurationReached` — the file is good, so it is kept.
private final class MovieRecordingDelegate: NSObject, AVCaptureFileOutputRecordingDelegate, @unchecked Sendable {
    private let completion: @Sendable (URL?) -> Void

    init(completion: @escaping @Sendable (URL?) -> Void) {
        self.completion = completion
    }

    func fileOutput(_ output: AVCaptureFileOutput,
                    didFinishRecordingTo outputFileURL: URL,
                    from connections: [AVCaptureConnection],
                    error: (any Error)?) {
        if let error = error as NSError?,
           error.domain == AVFoundationErrorDomain,
           error.code == AVError.maximumDurationReached.rawValue
            || (error.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool) == true {
            completion(outputFileURL)
            return
        }
        completion(error == nil ? outputFileURL : nil)
    }
}
