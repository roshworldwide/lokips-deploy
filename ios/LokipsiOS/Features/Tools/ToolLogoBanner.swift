import SwiftUI
import NukeUI
import UIKit

/// Web Network's catalogue tools carry a square favicon-service logo
/// (`google.com/s2/favicons`) instead of a 16:9 banner. Blank 70: on the tool
/// card the logo fills the banner — drawn at the banner's full height rather
/// than small in the middle — and the space either side takes the colour of
/// the logo's own left and right edges, so a logo on a solid tile reads as one
/// banner. Logos whose sides aren't one flat colour (transparent, gradient)
/// sit full-height on white, the background favicons are drawn for.
/// The tool view page keeps its square logo.
struct ToolLogoBanner: View {
    let url: URL

    nonisolated static func isLogo(_ image: String) -> Bool { image.contains("s2/favicons") }

    /// At most this many points per source pixel: a 32 px favicon and up
    /// fills the banner, a 16 px one (a few sites have nothing bigger) stops
    /// at 48 pt instead of turning into a blur.
    nonisolated static let maxUpscale: CGFloat = 3

    /// Breathing room for a logo that sits on white rather than its own colour.
    nonisolated static let plainInset: CGFloat = 8

    var body: some View {
        LazyImage(url: url) { state in
            if let image = state.imageContainer?.image {
                let fill = Self.fill(for: image, url: url)
                GeometryReader { geo in
                    let inset = fill == nil ? Self.plainInset : 0
                    let pixels = image.cgImage.map { CGFloat(max($0.width, $0.height)) } ?? max(image.size.width, image.size.height)
                    let cap = pixels * Self.maxUpscale
                    ZStack {
                        Color(uiColor: fill ?? .white)
                        Image(uiImage: image)
                            .resizable()
                            .interpolation(.high)
                            .scaledToFit()
                            .frame(maxWidth: min(geo.size.width - 2 * inset, cap),
                                   maxHeight: min(geo.size.height - 2 * inset, cap))
                            .accessibilityIdentifier("tool-logo")
                    }
                    .frame(width: geo.size.width, height: geo.size.height)
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("tool-logo-banner")
                }
            }
        }
    }

    // MARK: - Edge colour

    private struct Entry { let color: UIColor? }
    @MainActor private static var cache: [URL: Entry] = [:]

    @MainActor private static func fill(for image: UIImage, url: URL) -> UIColor? {
        if let hit = cache[url] { return hit.color }
        let color = image.cgImage.flatMap(sideColor(of:))
        if cache.count > 400 { cache.removeAll() }
        cache[url] = Entry(color: color)
        return color
    }

    /// The colour of the logo's left and right edges when both are the same
    /// flat, opaque colour; nil otherwise. Samples one pixel in from each side
    /// over the middle half of a 64 × 64 rendition, so a rounded tile's
    /// transparent corners and anti-aliased rim don't count.
    nonisolated static func sideColor(of image: CGImage) -> UIColor? {
        let n = 64
        var px = [UInt8](repeating: 0, count: n * n * 4)
        let drawn: Bool = px.withUnsafeMutableBytes { buf in
            guard let ctx = CGContext(
                data: buf.baseAddress, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return false }
            ctx.interpolationQuality = .medium
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: n, height: n))
            return true
        }
        guard drawn else { return nil }

        var sides: [[Double]] = []
        for x in [1, n - 2] {
            var samples: [[Double]] = []
            for y in (n / 4)..<(3 * n / 4) {
                let i = (y * n + x) * 4
                let a = Double(px[i + 3])
                guard a > 200 else { continue }
                // Un-premultiply.
                samples.append([Double(px[i]) * 255 / a, Double(px[i + 1]) * 255 / a, Double(px[i + 2]) * 255 / a])
            }
            // Mostly transparent: no edge colour to extend.
            guard Double(samples.count) >= Double(n / 2) * 0.9 else { return nil }
            let mean = (0..<3).map { c in samples.reduce(0) { $0 + $1[c] } / Double(samples.count) }
            let spread = (0..<3).map { c in
                (samples.reduce(0) { $0 + ($1[c] - mean[c]) * ($1[c] - mean[c]) } / Double(samples.count)).squareRoot()
            }
            // Not one flat colour (a gradient, artwork running off the edge).
            guard spread.max()! <= 12 else { return nil }
            sides.append(mean)
        }
        guard (0..<3).allSatisfy({ abs(sides[0][$0] - sides[1][$0]) <= 24 }) else { return nil }
        let rgb = (0..<3).map { min(255, (sides[0][$0] + sides[1][$0]) / 2) / 255 }
        return UIColor(red: rgb[0], green: rgb[1], blue: rgb[2], alpha: 1)
    }
}
