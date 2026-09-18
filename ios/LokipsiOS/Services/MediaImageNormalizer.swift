import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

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
            if data.count <= maxBytes { return .ready(data: data, ext: ext) }
        } else if !(type.conforms(to: .heic) || type.conforms(to: .heif)) {
            return .unsupported
        }
        for maxPixel in [4096, 3072, 2048, 1600, 1280, 1024] {
            if let jpeg = jpeg(from: src, maxPixel: maxPixel), jpeg.count <= maxBytes {
                return .ready(data: jpeg, ext: "jpg")
            }
        }
        return .tooLarge
    }

    static func thumbnail(_ data: Data, maxPixel: Int = 160) -> Data? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(src) > 0 else { return nil }
        return jpeg(from: src, maxPixel: maxPixel)
    }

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
