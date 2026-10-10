import XCTest
@testable import LokipsiOS

/// `/trending` and `/news` are snake_case (they mirror the admin panel's
/// contract), and an article only opens when its URL is http(s).
final class SearchHeroCardTests: XCTestCase {
    private func card(_ json: String) throws -> HeroCard {
        try JSONDecoder().decode(HeroCard.self, from: Data(json.utf8))
    }

    func test_decodesSnakeCaseAndDefaults() throws {
        let trending = try JSONDecoder().decode(SearchTrending.self, from: Data("""
        { "hero": { "id": 3, "slot": "trending_hero", "kind": "topic_broadcast",
                    "badge_label": "Live · Delhi", "badge_color": "purple", "headline": "Paper leak protest",
                    "hashtag": "#PaperLeak", "article_url": null, "article_source": null,
                    "post_count": 19200, "cta_label": "View →", "created_at": "2026-10-09T11:30:00.000Z" },
          "list": [ { "rank": 1, "hashtag": "#paperleak", "post_count": 12, "category": "Politics",
                      "spark": [0, 2, 1, 4, 3, 0, 2] },
                    { "rank": 2, "hashtag": "#gpt6", "post_count": 3, "category": "Tech" } ] }
        """.utf8))
        let hero = try XCTUnwrap(trending.hero)
        XCTAssertEqual(hero.badgeLabel, "Live · Delhi")
        XCTAssertEqual(hero.postCount, 19200)
        XCTAssertEqual(hero.chips, [])                      // missing → []
        XCTAssertEqual(hero.topicTag, "PaperLeak")
        XCTAssertNil(hero.safeArticleURL)
        XCTAssertEqual(heroBadgeFill(hero.badgeColor), heroBadgeFill("blue")) // unknown → blue
        XCTAssertEqual(trending.list.first?.postCount, 12)
        XCTAssertEqual(trending.list.first?.category, "Politics")
        XCTAssertEqual(trending.list.first?.spark, [0, 2, 1, 4, 3, 0, 2])
        XCTAssertNil(trending.list.last?.spark)            // an older server: no sparkline

        let empty = try JSONDecoder().decode(SearchTrending.self, from: Data(#"{ "hero": null, "list": [] }"#.utf8))
        XCTAssertNil(empty.hero)
    }

    func test_articleOpensOnlyHttpURLs() throws {
        func article(_ url: String) throws -> HeroCard {
            try card("""
            { "id": 1, "kind": "external_article", "badge_label": "Mint · 3h", "headline": "Nifty",
              "article_url": "\(url)", "chips": [], "post_count": 0, "cta_label": "Read Now →" }
            """)
        }
        XCTAssertEqual(try article("https://www.livemint.com/markets/x").safeArticleURL?.host, "www.livemint.com")
        XCTAssertNotNil(try article("http://example.com/a").safeArticleURL)
        XCTAssertNil(try article("javascript:alert(1)").safeArticleURL)
        XCTAssertNil(try article("data:text/html,hi").safeArticleURL)
        XCTAssertNil(try article("file:///etc/passwd").safeArticleURL)
        XCTAssertTrue(try article("https://a.com").isArticle)
    }

    /// The chip row: the admin's chips (as the mock draws them); a card without
    /// any shows its hashtags instead (admins often type only "#Delhi
    /// #JantarMantar"). No case-duplicates, at most 4.
    func test_cardChipsAreTheAdminsChipsElseTheHashtags() throws {
        let multi = try card("""
        { "id": 7, "kind": "topic_broadcast", "badge_label": "Live", "headline": "March to Jantar Mantar",
          "hashtag": "#Delhi #JantarMantar", "chips": [], "post_count": 19, "cta_label": "View →" }
        """)
        XCTAssertEqual(cardTags(multi), ["#Delhi", "#JantarMantar"])
        XCTAssertEqual(multi.topicTag, "Delhi #JantarMantar")   // the search matches either tag

        let mixed = try card("""
        { "id": 8, "kind": "topic_broadcast", "badge_label": "Live", "headline": "x",
          "hashtag": "#PaperLeak, Delhi", "chips": ["#delhi", "Politics", "CBSE", "Students", "Extra"],
          "post_count": 0, "cta_label": "View →" }
        """)
        XCTAssertEqual(cardTags(mixed), ["#delhi", "Politics", "CBSE", "Students"])

        let dupes = try card("""
        { "id": 10, "kind": "topic_broadcast", "badge_label": "Live", "headline": "x",
          "hashtag": "#Delhi #delhi #JantarMantar", "chips": ["  "], "post_count": 0, "cta_label": "View →" }
        """)
        XCTAssertEqual(cardTags(dupes), ["#Delhi", "#JantarMantar"])

        let article = try card("""
        { "id": 9, "kind": "external_article", "badge_label": "Mint · 3h", "headline": "Nifty",
          "article_url": "https://www.livemint.com/", "chips": ["Finance", "Mint"], "post_count": 87,
          "cta_label": "Read Now →" }
        """)
        XCTAssertEqual(cardTags(article), ["Finance", "Mint"])
    }

    /// Web's `sparkPoints`: the series' own min...max fills the box, newest on
    /// the right, rising upward; a flat week is a mid-line.
    func test_sparkPoints() {
        let points = sparkPoints([0, 5, 10], width: 48, height: 24, pad: 2)
        XCTAssertEqual(points, [CGPoint(x: 2, y: 22), CGPoint(x: 24, y: 12), CGPoint(x: 46, y: 2)])
        XCTAssertEqual(sparkPoints([3, 3, 3], width: 48, height: 24, pad: 2).map(\.y), [12, 12, 12])
        XCTAssertEqual(sparkPoints([4], width: 48, height: 24, pad: 2), [])
    }
}
