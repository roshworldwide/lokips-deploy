import SwiftUI
import XCTest
@testable import LokipsiOS

/// Blank 70's iOS fixes that can be pinned without a backend. The rest (the
/// bar on the inbox and the Opinions home, live chat, the logos on the Web
/// Network cards) is covered by NavBarVerifyTour's test_lowerNavBarTour and
/// test_b70_* against a local backend.
@MainActor
final class Blank70Tests: XCTestCase {

    // MARK: 4 — 260 characters before "Show more"

    func testPostShowsTwoHundredSixtyCharactersBeforeShowMore() {
        XCTAssertEqual(PostCardView.collapsedCharacterLimit, 260)

        let exactly260 = String(repeating: "a", count: 260)
        XCTAssertFalse(PostCardView.isLongText(exactly260), "260 characters fit: no Show more")
        XCTAssertEqual(PostCardView.collapsedText(exactly260), exactly260)

        // 141–260 used to be cut at 140.
        let was140 = String(repeating: "b", count: 200)
        XCTAssertFalse(PostCardView.isLongText(was140))
        XCTAssertEqual(PostCardView.collapsedText(was140), was140)

        let long = String(repeating: "c", count: 259) + "X" + String(repeating: "d", count: 40)
        XCTAssertTrue(PostCardView.isLongText(long))
        let shown = PostCardView.collapsedText(long)
        XCTAssertEqual(shown.count, 261)
        XCTAssertTrue(shown.hasSuffix("X…"), "cut after character 260")
    }

    func testCollapseCountsCharactersNotBytes() {
        // Emoji and Devanagari are one character each, as the user sees them.
        let text = String(repeating: "🙂", count: 130) + String(repeating: "न", count: 130)
        XCTAssertEqual(text.count, 260)
        XCTAssertFalse(PostCardView.isLongText(text))
        XCTAssertTrue(PostCardView.isLongText(text + "!"))
    }

    // MARK: 3 — the Clips icon on Search
    // Since the FrostGlass Search (2026-10-11) the tabs are the mock's, text
    // only: Trending | News | People. Clips results keep the app's Clips icon
    // on their tiles, as does the sidebar's row.

    func testSearchTabsAreTheMocksAndClipsKeepTheirIcon() throws {
        XCTAssertEqual(SearchView.BrowseTab.allCases.map(\.rawValue), ["Trending", "News", "People"])
        let image = try XCTUnwrap(UIImage(named: "NavVideos"), "the sidebar's and the clip tiles' Clips icon")
        XCTAssertEqual(image.renderingMode, .alwaysTemplate, "it takes the tile badge's tint")
    }

    // MARK: 6 — live chat

    func testOpenChatChecksForMessagesEveryTwoSeconds() {
        XCTAssertEqual(ConversationView.livePollInterval, .seconds(2))
    }

    // MARK: 7 — the tool card's logo

    func testOnlyFaviconServiceImagesAreTreatedAsLogos() {
        XCTAssertTrue(ToolLogoBanner.isLogo("https://www.google.com/s2/favicons?domain=snyk.io&sz=256"))
        XCTAssertFalse(ToolLogoBanner.isLogo("https://cdn.lokips.com/tools/banner.jpg"))
    }

    func testLogoOnASolidTileExtendsThatColour() throws {
        let maroon = UIColor(red: 0.4, green: 0.1, blue: 0.2, alpha: 1)
        let color = try XCTUnwrap(ToolLogoBanner.sideColor(of: logo(size: 192, background: maroon, cornerRadius: 0)))
        assertColor(color, maroon)
    }

    func testRoundedTileUsesItsSideColourNotItsTransparentCorners() throws {
        let orange = UIColor(red: 0.95, green: 0.33, blue: 0.2, alpha: 1)
        let color = try XCTUnwrap(ToolLogoBanner.sideColor(of: logo(size: 256, background: orange, cornerRadius: 56)))
        assertColor(color, orange)
    }

    func testWhiteSquareLogoExtendsWhite() throws {
        let color = try XCTUnwrap(ToolLogoBanner.sideColor(of: logo(size: 48, background: .white, cornerRadius: 0)))
        assertColor(color, .white)
    }

    func testTransparentLogoHasNoEdgeColour() {
        XCTAssertNil(ToolLogoBanner.sideColor(of: logo(size: 128, background: nil, cornerRadius: 0)),
                     "a glyph on transparency sits on white")
    }

    func testCircleLogoHasNoEdgeColour() {
        XCTAssertNil(ToolLogoBanner.sideColor(of: logo(size: 180, background: .systemBlue, cornerRadius: 90)),
                     "a round logo's sides are transparent")
    }

    func testSidesOfDifferentColoursHaveNoEdgeColour() {
        let image = draw(size: 128) { ctx in
            ctx.setFillColor(UIColor.black.cgColor); ctx.fill(CGRect(x: 0, y: 0, width: 64, height: 128))
            ctx.setFillColor(UIColor.white.cgColor); ctx.fill(CGRect(x: 64, y: 0, width: 64, height: 128))
        }
        XCTAssertNil(ToolLogoBanner.sideColor(of: image), "a left/right split can't be extended as one colour")
    }

    func testGradientSidesHaveNoEdgeColour() {
        let image = draw(size: 128) { ctx in
            for y in 0..<128 {
                ctx.setFillColor(UIColor(white: CGFloat(y) / 127, alpha: 1).cgColor)
                ctx.fill(CGRect(x: 0, y: y, width: 128, height: 1))
            }
        }
        XCTAssertNil(ToolLogoBanner.sideColor(of: image), "a gradient edge would show a seam")
    }

    // MARK: - Helpers

    /// A square favicon: a tile (or transparency) with a dark glyph in the middle.
    private func logo(size: Int, background: UIColor?, cornerRadius: CGFloat) -> CGImage {
        draw(size: size) { ctx in
            let s = CGFloat(size)
            if let background {
                ctx.setFillColor(background.cgColor)
                ctx.addPath(CGPath(roundedRect: CGRect(x: 0, y: 0, width: s, height: s),
                                   cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil))
                ctx.fillPath()
            }
            ctx.setFillColor(UIColor(red: 0.1, green: 0.1, blue: 0.1, alpha: 1).cgColor)
            ctx.fillEllipse(in: CGRect(x: s * 0.3, y: s * 0.3, width: s * 0.4, height: s * 0.4))
        }
    }

    private func draw(size: Int, _ body: (CGContext) -> Void) -> CGImage {
        let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        body(ctx)
        return ctx.makeImage()!
    }

    private func assertColor(_ a: UIColor, _ b: UIColor, file: StaticString = #filePath, line: UInt = #line) {
        var (r1, g1, b1, a1) = (CGFloat(0), CGFloat(0), CGFloat(0), CGFloat(0))
        var (r2, g2, b2, a2) = (CGFloat(0), CGFloat(0), CGFloat(0), CGFloat(0))
        a.getRed(&r1, green: &g1, blue: &b1, alpha: &a1)
        b.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
        XCTAssertEqual(r1, r2, accuracy: 0.02, file: file, line: line)
        XCTAssertEqual(g1, g2, accuracy: 0.02, file: file, line: line)
        XCTAssertEqual(b1, b2, accuracy: 0.02, file: file, line: line)
    }
}
