import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Turns whatever the photo library hands over into bytes the server accepts.
///
/// A modern iPhone shoots HEIC by default and the server takes only
/// jpg/jpeg/png/webp, so a library photo usually needs a transcode. The
/// picker's `supportedContentTypes` lists what it *can* vend, not what it did,
/// so the format is sniffed from the bytes instead. Anything ImageIO can open
/// but the spec doesn't list (GIF, TIFF, BMP, RAW…) is rejected — the same
/// verdict the Files path and the server give it.
enum MediaImageNormalizer {
    enum Outcome: Equatable {
        case ready(data: Data, ext: String)
        case unsupported
        case tooLarge
    }

    static func normalize(_ data: Data, maxBytes: Int = MediaGate.maxImageBytes) -> Outcome {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(src) > 0,
              let uti = CGImageSourceGetType(src) as String?,
              let type = UTType(uti) else { return .unsupported }
        if let ext = passthroughExt(type) {
            // An accepted format that fits goes up untouched — the server
            // sees the original, exactly as it would from the web client.
            if data.count <= maxBytes { return .ready(data: data, ext: ext) }
        } else if !(type.conforms(to: .heic) || type.conforms(to: .heif)) {
            return .unsupported
        }
        // HEIC/HEIF, or an accepted format over the limit: re-encode as JPEG,
        // stepping the long edge down until it fits. A 48 MP shot re-encoded
        // at full size lands well past 5 MB, and "try compressing it" is not
        // an action a phone user can take on a photo they just took. The
        // first pass is already bounded at 4096 px: ImageIO never upscales a
        // thumbnail, so smaller images keep their size, and a full-size
        // decode of a 48 MP source (hundreds of MB) is never asked for.
        // The re-encode bakes orientation in and carries no EXIF (GPS
        // included) over. The pass-through above is the original file, as it
        // would be from the web client.
        for maxPixel in [4096, 3072, 2048, 1600, 1280, 1024] {
            if let jpeg = jpeg(from: src, maxPixel: maxPixel), jpeg.count <= maxBytes {
                return .ready(data: jpeg, ext: "jpg")
            }
        }
        return .tooLarge
    }

    // MARK: Previews for the attachment chip

    /// A small JPEG of the image, for the chip that says what is attached.
    static func thumbnail(_ data: Data, maxPixel: Int = 160) -> Data? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(src) > 0 else { return nil }
        return jpeg(from: src, maxPixel: maxPixel)
    }

    /// The first frame of a video file, as a small JPEG. nil if AVFoundation
    /// can't read the clip — the chip falls back to a film icon.
    static func videoThumbnail(url: URL, maxPixel: Int = 160) async -> Data? {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: maxPixel, height: maxPixel)
        guard let frame = try? await generator.image(at: .zero).image else { return nil }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dest, frame, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { return nil }
        return out as Data
    }

    private static func passthroughExt(_ type: UTType) -> String? {
        if type.conforms(to: .jpeg) { return "jpg" }
        if type.conforms(to: .png)  { return "png" }
        if type.conforms(to: .webP) { return "webp" }
        return nil
    }

    private static func jpeg(from src: CGImageSource, maxPixel: Int) -> Data? {
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { return nil }
        return out as Data
    }
}
