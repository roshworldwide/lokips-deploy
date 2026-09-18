import XCTest
import SwiftUI
@testable import LokipsiOS

@MainActor
final class SubscriptionBadgeRenderTests: XCTestCase {
    private func render(_ tier: SubscriptionTier, size: CGFloat) -> UIImage? {
        let renderer = ImageRenderer(content:
            SubscriptionBadge(tier: tier, size: size)
                .frame(width: size, height: size)
                .background(Color.white)
        )
        renderer.scale = 3
        return renderer.uiImage
    }

    private func colour(_ image: UIImage, atFraction p: CGPoint) -> (r: Int, g: Int, b: Int)? {
        guard let cg = image.cgImage else { return nil }
        let x = Int(CGFloat(cg.width) * p.x), y = Int(CGFloat(cg.height) * p.y)
        var pixel = [UInt8](repeating: 0, count: 4)
        guard let ctx = CGContext(data: &pixel, width: 1, height: 1, bitsPerComponent: 8,
                                  bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(cg, in: CGRect(x: -CGFloat(x), y: -CGFloat(cg.height - y - 1),
                                width: CGFloat(cg.width), height: CGFloat(cg.height)))
        return (Int(pixel[0]), Int(pixel[1]), Int(pixel[2]))
    }

    func test_rendersBothTiersAndWritesPreview() throws {
        for (tier, name) in [(SubscriptionTier.bureaucrat, "bureaucrat"), (.portfolio, "portfolio")] {
            let image = try XCTUnwrap(render(tier, size: 96), "\(name) failed to render")
            try? FileManager.default.createDirectory(atPath: "/tmp/badge-check", withIntermediateDirectories: true)
            try image.pngData()?.write(to: URL(fileURLWithPath: "/tmp/badge-check/ios-\(name).png"))

            let centre = try XCTUnwrap(colour(image, atFraction: CGPoint(x: 0.5, y: 0.55)))
            XCTAssertLessThan(centre.r + centre.g + centre.b, 400,
                              "\(name): centre should be the dark crown, got \(centre)")

            let upper = try XCTUnwrap(colour(image, atFraction: CGPoint(x: 0.5, y: 0.12)))
            if tier == .bureaucrat {
                XCTAssertGreaterThan(upper.r, upper.b, "bureaucrat should read red at the top, got \(upper)")
            } else {
                XCTAssertGreaterThan(upper.b, upper.r, "portfolio should read blue at the top, got \(upper)")
            }
        }
    }

    func test_sixteenPointBadgeIsNotBlank() throws {
        let image = try XCTUnwrap(render(.portfolio, size: 16))
        let centre = try XCTUnwrap(colour(image, atFraction: CGPoint(x: 0.5, y: 0.55)))
        XCTAssertLessThan(centre.r + centre.g + centre.b, 500,
                          "16pt badge rendered blank/white at its centre, got \(centre)")
    }
}
