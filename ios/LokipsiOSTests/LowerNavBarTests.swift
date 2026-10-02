import SwiftUI
import XCTest
@testable import LokipsiOS

/// The Social page's lower nav bar (LowerNavBar) draws its four icons from
/// the NavHome / NavVideos / NavOpinions / NavMessages SVG assets, tinted
/// blue for the page you're on and ink for the others — so they must ship as
/// template images.
@MainActor
final class LowerNavBarTests: XCTestCase {
    func testIconAssetsShipAsTemplateImages() throws {
        for name in ["NavHome", "NavVideos", "NavOpinions", "NavMessages"] {
            let image = try XCTUnwrap(UIImage(named: name), "\(name) is missing from Assets.xcassets")
            XCTAssertEqual(image.renderingMode, .alwaysTemplate, "\(name) must render as a template to take the tint")
            XCTAssertEqual(image.size, CGSize(width: 24, height: 24), "\(name) is drawn on a 24 pt grid")
        }
    }

    /// Visual check, not run by default: writes the bar (428 pt wide, @3x —
    /// an iPhone 14 Plus, the size of the design screenshot) in light and dark
    /// mode, and with an unread badge, to $TEST_RUNNER_NAVBAR_SHOT_DIR.
    func testRenderBarForVisualCheck() throws {
        guard let dir = ProcessInfo.processInfo.environment["NAVBAR_SHOT_DIR"] else {
            throw XCTSkip("Set TEST_RUNNER_NAVBAR_SHOT_DIR to write the bar's PNGs")
        }
        let variants: [(String, ColorScheme, Int)] = [("light", .light, 0), ("dark", .dark, 0), ("badge", .light, 3)]
        for (name, scheme, unread) in variants {
            let bar = LowerNavBar(unreadMessages: unread, openDrawer: {}, openVideos: {}, openOpinions: {}, openMessages: {})
                .frame(width: 428)
                .environment(\.colorScheme, scheme)
            let renderer = ImageRenderer(content: bar)
            renderer.scale = 3
            let png = try XCTUnwrap(renderer.uiImage?.pngData(), "rendering \(name) failed")
            try png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("navbar-\(name).png"))
        }
    }
}
