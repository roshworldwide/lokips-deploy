import SwiftUI
import XCTest
@testable import LokipsiOS

/// The locked Search design (`docs/design/search-trending-news.md`): the
/// values that can be checked without a screen, plus the render pass the
/// other visual tests in this target use.
@MainActor
final class SearchDesignTests: XCTestCase {

    // MARK: - The mock's palette

    func test_theSkyTintsAreTheMocksOwn() {
        XCTAssertEqual(SearchFrost.badgeBlue.hexRGB, 0x0284C7)
        XCTAssertEqual(SearchFrost.badgeDark.hexRGB, 0x0C4A6E)
        XCTAssertEqual(SearchFrost.badgeRed.hexRGB, 0xDC2626)
        XCTAssertEqual(SearchFrost.sky.hexRGB, 0x7DD3FC)
        XCTAssertEqual(SearchFrost.skyWash.hexRGB, 0xE0F2FE)
        XCTAssertEqual(SearchFrost.cardRadius, 18)
    }

    func test_anUnknownBadgeColourIsBlue() {
        XCTAssertEqual(heroBadgeFill("dark").hexRGB, SearchFrost.badgeDark.hexRGB)
        XCTAssertEqual(heroBadgeFill("red").hexRGB, SearchFrost.badgeRed.hexRGB)
        XCTAssertEqual(heroBadgeFill("purple").hexRGB, SearchFrost.badgeBlue.hexRGB)
        XCTAssertEqual(heroBadgeFill("").hexRGB, SearchFrost.badgeBlue.hexRGB)
    }

    // MARK: - Chips: the hashtag comes first

    func test_theCardsHashtagLeadsItsChips() throws {
        let card = try hero("""
        { "id": 1, "kind": "topic_broadcast", "badge_label": "Live · Delhi",
          "headline": "Paper leak protest", "hashtag": "#Delhi #JantarMantar",
          "chips": ["#protest"], "post_count": 12, "cta_label": "View →" }
        """)
        XCTAssertEqual(cardTags(card), ["#Delhi", "#JantarMantar", "#protest"])
    }

    func test_chipsAreDeduplicatedIgnoringCaseAndCappedAtFour() throws {
        let card = try hero("""
        { "id": 1, "kind": "topic_broadcast", "badge_label": "Live",
          "headline": "h", "hashtag": "#India",
          "chips": ["#india", "#a", "#b", "#c", "#d"], "post_count": 0, "cta_label": "View" }
        """)
        XCTAssertEqual(cardTags(card), ["#India", "#a", "#b", "#c"])
    }

    func test_aCardWithNoTagsHasNoChips() throws {
        let card = try hero("""
        { "id": 1, "kind": "external_article", "badge_label": "Mint · 3h",
          "headline": "Nifty", "article_url": "https://x.example/a",
          "chips": [], "post_count": 0, "cta_label": "Read Now →" }
        """)
        XCTAssertTrue(cardTags(card).isEmpty)
    }

    // MARK: - The sparkline

    func test_aSeriesIsScaledToItsOwnRangeAndRisesUpTheBox() {
        let points = Sparkline.points([1, 5, 3], width: 48, height: 24, pad: 2)
        XCTAssertEqual(points.count, 3)
        XCTAssertEqual(points[0].x, 2, accuracy: 0.01)
        XCTAssertEqual(points[2].x, 46, accuracy: 0.01)
        // The lowest value sits at the bottom inset, the highest at the top.
        XCTAssertEqual(points[0].y, 22, accuracy: 0.01)
        XCTAssertEqual(points[1].y, 2, accuracy: 0.01)
        XCTAssertGreaterThan(points[2].y, points[1].y)
    }

    func test_aFlatSeriesDrawsOnTheMidLine() {
        let points = Sparkline.points([4, 4, 4], width: 48, height: 24, pad: 2)
        XCTAssertTrue(points.allSatisfy { abs($0.y - 12) < 0.01 })
    }

    func test_aTrendWithoutASeriesGetsNoGraph() throws {
        let row = try JSONDecoder().decode(TrendingRow.self, from: Data("""
        { "rank": 1, "hashtag": "#ai", "post_count": 12, "category": "Tech" }
        """.utf8))
        XCTAssertTrue(row.spark.isEmpty, "no series means no graph, never a made-up line")
        XCTAssertTrue(Sparkline.points(row.spark, width: 48, height: 24, pad: 2).isEmpty)
        // One point is not a line either.
        XCTAssertTrue(Sparkline.points([7], width: 48, height: 24, pad: 2).isEmpty)
    }

    func test_aSeriesDecodesWhenTheServerSendsOne() throws {
        let row = try JSONDecoder().decode(TrendingRow.self, from: Data("""
        { "rank": 1, "hashtag": "#ai", "post_count": 12, "category": "Tech",
          "spark": [1,2,3,4,5,6,7] }
        """.utf8))
        XCTAssertEqual(row.spark, [1, 2, 3, 4, 5, 6, 7])
    }

    // MARK: - Visual check, not run by default

    /// Writes the live card and a trend row, light and dark, to
    /// $TEST_RUNNER_SEARCH_SHOT_DIR — the same pattern `LowerNavBarTests`
    /// uses, so no snapshot package is added.
    func test_renderForVisualCheck() throws {
        guard let dir = ProcessInfo.processInfo.environment["SEARCH_SHOT_DIR"] else {
            throw XCTSkip("Set TEST_RUNNER_SEARCH_SHOT_DIR to write the PNGs")
        }
        let card = try hero("""
        { "id": 1, "kind": "topic_broadcast", "badge_label": "Live · Delhi",
          "headline": "Paris is going to be a Muslim city very soon': Trump slams Macron",
          "hashtag": "#France #protest", "chips": [], "post_count": 19200,
          "cta_label": "View →" }
        """)
        let row = TrendingRow(rank: 1, hashtag: "#news", postCount: 14,
                              category: "Finance", spark: [2, 5, 3, 8, 6, 11, 9])
        for scheme in [ColorScheme.light, .dark] {
            let name = scheme == .light ? "light" : "dark"
            let view = VStack(spacing: 0) {
                SearchHeroBand(cards: [card]) { _ in }
                SearchSectionHeader(title: "Rising in India")
                SearchTrendRow(rank: 1, row: row) {}
            }
            .frame(width: 390)
            .environment(\.colorScheme, scheme)
            let renderer = ImageRenderer(content: view)
            renderer.scale = 3
            let png = try XCTUnwrap(renderer.uiImage?.pngData(), "rendering \(name) failed")
            try png.write(to: URL(fileURLWithPath: dir)
                .appendingPathComponent("search-trending-\(name).png"))
        }
    }

    // MARK: Helpers

    private func hero(_ json: String) throws -> HeroCard {
        try JSONDecoder().decode(HeroCard.self, from: Data(json.utf8))
    }
}

private extension Color {
    /// The sRGB triple, for comparing a token against the mock's hex.
    var hexRGB: Int {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        UIColor(self).getRed(&r, green: &g, blue: &b, alpha: &a)
        return (Int((r * 255).rounded()) << 16)
            | (Int((g * 255).rounded()) << 8)
            | Int((b * 255).rounded())
    }
}
