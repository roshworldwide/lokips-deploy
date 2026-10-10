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
          "list": [ { "rank": 1, "hashtag": "#paperleak", "post_count": 12, "category": "Politics" } ] }
        """.utf8))
        let hero = try XCTUnwrap(trending.hero)
        XCTAssertEqual(hero.badgeLabel, "Live · Delhi")
        XCTAssertEqual(hero.postCount, 19200)
        XCTAssertEqual(hero.chips, [])                      // missing → []
        XCTAssertEqual(hero.topicTag, "PaperLeak")
        XCTAssertNil(hero.safeArticleURL)
        XCTAssertEqual(SearchCardColors.badge(hero.badgeColor), SearchCardColors.badge("blue")) // unknown → blue
        XCTAssertEqual(trending.list.first?.postCount, 12)
        XCTAssertEqual(trending.list.first?.category, "Politics")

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
}
