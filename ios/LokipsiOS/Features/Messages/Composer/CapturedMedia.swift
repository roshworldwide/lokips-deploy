import AVFoundation
import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// Turning what the camera or the picker produced into what gets uploaded
/// (A5, A6).
enum CapturedMedia {

    // MARK: Photos

    /// Upright, at most `PHOTO_MAX_LONG_SIDE_PX` on its longest side, JPEG at
    /// 0.8 — and with no location or other metadata.
    ///
    /// Drawing the image into a renderer and encoding the result is what
    /// drops EXIF and GPS: nothing of the original file's metadata survives
    /// `UIImage` → `jpegData`. There is a test for that (Part E).
    static func photoJPEG(from data: Data) -> Data? {
        guard let image = UIImage(data: data) else { return nil }
        return photoJPEG(from: image)
    }

    static func photoJPEG(from image: UIImage) -> Data? {
        upright(resize(image, maxLongSide: MessagesConstants.photoMaxLongSidePx))
            .jpegData(compressionQuality: MessagesConstants.photoJPEGQuality)
    }

    static func resize(_ image: UIImage, maxLongSide: CGFloat) -> UIImage {
        let longest = max(image.size.width, image.size.height)
        guard longest > maxLongSide else { return image }
        let scale = maxLongSide / longest
        let target = CGSize(width: (image.size.width * scale).rounded(),
                            height: (image.size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
    }

    /// Redraws a rotated image so the pixels themselves are the right way up,
    /// rather than relying on an orientation flag the receiver may ignore.
    static func upright(_ image: UIImage) -> UIImage {
        guard image.imageOrientation != .up else { return image }
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = image.scale
        return UIGraphicsImageRenderer(size: image.size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: image.size))
        }
    }

    // MARK: Videos

    /// Re-encodes a camera clip to 720p mp4, optimised for streaming. Returns
    /// nil when the export fails — the caller then uploads the original.
    static func export720p(_ source: URL) async -> URL? {
        let asset = AVURLAsset(url: source)
        guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPreset1280x720)
        else { return nil }
        let destination = OutgoingMessageFiles.directory
            .appendingPathComponent("camera-\(UUID().uuidString).mp4")
        session.outputURL = destination
        session.outputFileType = .mp4
        session.shouldOptimizeForNetworkUse = true

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            session.exportAsynchronously { continuation.resume() }
        }
        guard session.status == .completed,
              FileManager.default.fileExists(atPath: destination.path)
        else {
            OutgoingMessageFiles.remove(destination)
            return nil
        }
        return destination
    }

    static func duration(of url: URL) async -> Double {
        let asset = AVURLAsset(url: url)
        guard let seconds = try? await asset.load(.duration).seconds, seconds.isFinite else { return 0 }
        return seconds
    }

    /// A6's checks, before anything is uploaded. Nil means it can be sent.
    static func refusal(forVideoAt url: URL, duration: Double) -> String? {
        let size = OutgoingMessageFiles.size(of: url)
        if size > MessagesConstants.videoMaxBytes {
            let formatter = ByteCountFormatter()
            formatter.allowedUnits = [.useMB, .useGB]
            formatter.countStyle = .file
            return MessagesCopy.videoTooBig(size: formatter.string(fromByteCount: Int64(size)))
        }
        if duration > MessagesConstants.videoMaxSec { return MessagesCopy.videoTooLong }
        return nil
    }

    /// The first frame, for the preview pager's thumbnails.
    static func thumbnail(for url: URL) async -> UIImage? {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 320, height: 320)
        guard let cgImage = try? await generator.image(at: .zero).image else { return nil }
        return UIImage(cgImage: cgImage)
    }
}

/// One thing the user picked or captured, waiting in the preview screen.
struct PendingAttachment: Identifiable, Equatable {
    enum Kind: Equatable { case photo, video }

    let id = UUID()
    let kind: Kind
    /// Where the bytes are, ready to upload.
    let url: URL
    /// A photo's own image, or a video's first frame.
    var preview: UIImage?
    var durationSec: Double = 0

    var isVideo: Bool { kind == .video }

    static func == (lhs: PendingAttachment, rhs: PendingAttachment) -> Bool { lhs.id == rhs.id }
}
