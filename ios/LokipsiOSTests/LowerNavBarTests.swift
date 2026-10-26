import SwiftUI
import XCTest
@testable import LokipsiOS

/// The lower nav bar (LowerNavBar): Home · Clips · Drops · Search · Messages,
/// Drops in the middle with its own icon (2026-10-22).
/// The drawer's Clips row and Search's Clips tab still draw the NavVideos
/// asset, tinted like the text beside them, so it must ship as a template.
@MainActor
final class LowerNavBarTests: XCTestCase {
    func testClipsIconShipsAsTemplateImage() throws {
        let image = try XCTUnwrap(UIImage(named: "NavVideos"), "NavVideos is missing from Assets.xcassets")
        XCTAssertEqual(image.renderingMode, .alwaysTemplate, "NavVideos must render as a template to take the tint")
        XCTAssertEqual(image.size, CGSize(width: 24, height: 24), "NavVideos is drawn on a 24 pt grid")
        XCTAssertNil(UIImage(named: "NavOpinions"), "the Opinions icon is still in the app")
    }

    /// The bar's middle item draws Drops' own icon (the drop in a ring), as a
    /// template so it takes the bar's ink and muted tints.
    func testDropsIconShipsAsTemplateImage() throws {
        let image = try XCTUnwrap(UIImage(named: "NavDrops"), "NavDrops is missing from Assets.xcassets")
        XCTAssertEqual(image.renderingMode, .alwaysTemplate, "NavDrops must render as a template to take the tint")
        XCTAssertEqual(image.size, CGSize(width: 24, height: 24), "NavDrops is drawn on a 24 pt grid")
    }

    /// Visual check, not run by default: writes the bar (428 pt wide, @3x) on
    /// Social and on the inbox, in light and dark mode, and with an unread
    /// badge, to $TEST_RUNNER_NAVBAR_SHOT_DIR.
    func testRenderBarForVisualCheck() throws {
        guard let dir = ProcessInfo.processInfo.environment["NAVBAR_SHOT_DIR"] else {
            throw XCTSkip("Set TEST_RUNNER_NAVBAR_SHOT_DIR to write the bar's PNGs")
        }
        let variants: [(String, LowerNavBar.Page, ColorScheme, Int)] = [
            ("light", .home, .light, 0), ("dark", .home, .dark, 0),
            ("badge", .home, .light, 3), ("inbox", .messages, .light, 0), ("drops", .drops, .light, 0),
            ("search", .search, .light, 0),
        ]
        for (name, page, scheme, unread) in variants {
            let bar = LowerNavBar(page: page, unreadMessages: unread, openHome: {}, openClips: {},
                                  openDrops: {}, openSearch: {}, openMessages: {})
                .frame(width: 428)
                .environment(\.colorScheme, scheme)
            let renderer = ImageRenderer(content: bar)
            renderer.scale = 3
            let png = try XCTUnwrap(renderer.uiImage?.pngData(), "rendering \(name) failed")
            try png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("navbar-\(name).png"))
        }
    }
}
