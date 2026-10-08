import XCTest
import AVFoundation
@testable import LokipsiOS

@MainActor
final class FeedVideoPauseTests: XCTestCase {
    private func makeController() -> FeedVideoPlayerController {
        FeedVideoPlayerController()
    }

    func test_pauseNotificationStopsPlayback() async throws {
        let controller = makeController()
        controller.player.play()
        XCTAssertGreaterThan(controller.player.rate, 0, "precondition: player is running")

        NotificationCenter.default.post(name: .lokipsPauseVideos, object: nil)
        try await Task.sleep(nanoseconds: 200_000_000)

        XCTAssertEqual(controller.player.rate, 0,
                       "the composer sheet covering the feed must pause playback")
    }

    func test_stopNotificationClearsTheItem() async throws {
        let controller = makeController()
        controller.setActive(url: URL(string: "https://example.com/clip.mp4")!)
        XCTAssertNotNil(controller.player.currentItem, "precondition: an item is loaded")

        NotificationCenter.default.post(name: .lokipsStopVideos, object: nil)
        try await Task.sleep(nanoseconds: 200_000_000)

        XCTAssertEqual(controller.player.rate, 0, "sign-out must stop playback")
        XCTAssertNil(controller.player.currentItem,
                     "sign-out must release the clip, not just pause it")
    }

    func test_resumeWithoutItemDoesNothing() {
        let controller = makeController()
        controller.resume()
        XCTAssertEqual(controller.player.rate, 0)
    }

    /// Client 2026-10-08: a feed video card went black while its clip loaded.
    /// The card keeps its poster until `renderingURL` is its clip — which must
    /// come once the clip plays, and be cleared the moment another takes over.
    func test_aClipCountsAsShowingOnlyOnceItsFramesPlay() async throws {
        let controller = makeController()
        controller.isMuted = true
        let clip = try Self.makeClip(named: "showing-a")
        controller.setActive(url: clip)
        XCTAssertNil(controller.renderingURL, "nothing decoded yet")

        let deadline = Date().addingTimeInterval(8)
        while controller.renderingURL != clip, Date() < deadline {
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTAssertEqual(controller.renderingURL, clip, "a playing clip must count as showing, or its card never shows it")

        let next = try Self.makeClip(named: "showing-b")
        controller.setActive(url: next)
        XCTAssertNil(controller.renderingURL, "the next clip isn't showing until its own frames are")
        controller.release()
        XCTAssertNil(controller.renderingURL)
    }

    /// A one-second 64×64 H.264 clip in the temporary directory.
    private static func makeClip(named name: String) throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(name)-\(UUID().uuidString).mp4")
        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 64, AVVideoHeightKey: 64,
        ])
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: 64, kCVPixelBufferHeightKey as String: 64,
        ])
        writer.add(input)
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)
        for frame in 0..<30 {
            while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.01) }
            var buffer: CVPixelBuffer?
            CVPixelBufferCreate(nil, 64, 64, kCVPixelFormatType_32BGRA, nil, &buffer)
            guard let buffer else { throw NSError(domain: "clip", code: 1) }
            CVPixelBufferLockBaseAddress(buffer, [])
            memset(CVPixelBufferGetBaseAddress(buffer), Int32(frame * 8), CVPixelBufferGetDataSize(buffer))
            CVPixelBufferUnlockBaseAddress(buffer, [])
            adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: 30))
        }
        input.markAsFinished()
        let done = DispatchSemaphore(value: 0)
        writer.finishWriting { done.signal() }
        done.wait()
        guard writer.status == .completed else { throw writer.error ?? NSError(domain: "clip", code: 2) }
        return url
    }
}
