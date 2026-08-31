import XCTest
@testable import LokipsiOS

/// Universal Link routing. A shared lokips.com link used to open the browser
/// even with the app installed; these pin the shapes that must now open in-app,
/// and — just as important — the ones that must still fall through to the web.
final class DeepLinkTests: XCTestCase {

    private func parse(_ s: String) -> DeepLink? {
        guard let url = URL(string: s) else {
            XCTFail("bad URL \(s)")
            return nil
        }
        return DeepLink.parse(url)
    }

    func test_postLinks() {
        // The exact shape ShareLinks emits, and the one in the WhatsApp screenshot.
        XCTAssertEqual(parse("https://www.lokips.com/post/pst_mtcnzmbe_35800b5d7bbd"),
                       .post("pst_mtcnzmbe_35800b5d7bbd"))
        XCTAssertEqual(parse("https://lokips.com/post/pst_mt0wfvhm_ec8a3885fcdd"),
                       .post("pst_mt0wfvhm_ec8a3885fcdd"))
        // A reply-thread link opens the post it belongs to.
        XCTAssertEqual(parse("https://www.lokips.com/post/pst_abc/thread/rpl_def"),
                       .post("pst_abc"))
        // Trailing slash must not change the result.
        XCTAssertEqual(parse("https://lokips.com/post/pst_abc/"), .post("pst_abc"))
    }

    func test_profileLinks() {
        XCTAssertEqual(parse("https://www.lokips.com/profile/mastivibes"), .profile("mastivibes"))
        // Web's short form, as seen in the shared "Join me on Lokips!" message.
        XCTAssertEqual(parse("https://lokips.com/@mastivibes"), .profile("mastivibes"))
        // An @ that slipped into the long form is normalised, not doubled up.
        XCTAssertEqual(parse("https://lokips.com/profile/@mastivibes"), .profile("mastivibes"))
    }

    func test_toolLinks() {
        // From the screenshot.
        XCTAssertEqual(parse("https://lokips.com/tool/tol_mrxjkpde_f3df6c07827e"),
                       .tool("tol_mrxjkpde_f3df6c07827e"))
        XCTAssertEqual(parse("https://www.lokips.com/tool/some-slug"), .tool("some-slug"))
    }

    func test_queryAndFragmentAreIgnored() {
        XCTAssertEqual(parse("https://lokips.com/post/pst_abc?utm_source=whatsapp"), .post("pst_abc"))
        XCTAssertEqual(parse("https://lokips.com/@bob#bio"), .profile("bob"))
    }

    func test_clubLinks() {
        // Clubs was briefly hidden on iOS and its links fell through to the
        // web. The page is back (client 2026-08-31 — only the mock data was
        // meant to go), and ClubDetailView hands out ShareLinks.club, so a
        // club link we emit has to open in-app like every other share.
        XCTAssertEqual(parse("https://www.lokips.com/club/clb_abc"), .club("clb_abc"))
        XCTAssertEqual(parse("https://lokips.com/club/some-slug/"), .club("some-slug"))
        XCTAssertNil(parse("https://lokips.com/club"))
        XCTAssertNil(parse("https://lokips.com/club/"))
    }

    func test_unhandledPathsFallThroughToTheBrowser() {
        // Marketing / unknown pages.
        XCTAssertNil(parse("https://lokips.com/"))
        XCTAssertNil(parse("https://lokips.com/pricing"))
        // Malformed: the id segment is missing.
        XCTAssertNil(parse("https://lokips.com/post"))
        XCTAssertNil(parse("https://lokips.com/post/"))
        XCTAssertNil(parse("https://lokips.com/profile"))
        XCTAssertNil(parse("https://lokips.com/@"))
    }

    func test_otherHostsAreNeverClaimed() {
        // A look-alike domain must not be treated as ours.
        XCTAssertNil(parse("https://lokips.com.evil.test/post/pst_abc"))
        XCTAssertNil(parse("https://evil.test/post/pst_abc"))
        // The Corporate View subdomain deliberately stays in the browser.
        XCTAssertNil(parse("https://corporateview.lokips.com/@bob"))
    }

    func test_hostsMatchTheEntitlement() {
        // If this changes, project.yml's applinks: list and the AASA must too.
        XCTAssertEqual(DeepLink.hosts, ["lokips.com", "www.lokips.com"])
    }
}
