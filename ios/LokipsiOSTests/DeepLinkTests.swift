import XCTest
@testable import LokipsiOS

final class DeepLinkTests: XCTestCase {

    private func parse(_ s: String) -> DeepLink? {
        guard let url = URL(string: s) else {
            XCTFail("bad URL \(s)")
            return nil
        }
        return DeepLink.parse(url)
    }

    func test_postLinks() {
        XCTAssertEqual(parse("https://www.lokips.com/post/pst_mtcnzmbe_35800b5d7bbd"),
                       .post("pst_mtcnzmbe_35800b5d7bbd"))
        XCTAssertEqual(parse("https://lokips.com/post/pst_mt0wfvhm_ec8a3885fcdd"),
                       .post("pst_mt0wfvhm_ec8a3885fcdd"))
        XCTAssertEqual(parse("https://www.lokips.com/post/pst_abc/thread/rpl_def"),
                       .post("pst_abc"))
        XCTAssertEqual(parse("https://lokips.com/post/pst_abc/"), .post("pst_abc"))
    }

    func test_profileLinks() {
        XCTAssertEqual(parse("https://www.lokips.com/profile/mastivibes"), .profile("mastivibes"))
        XCTAssertEqual(parse("https://lokips.com/@mastivibes"), .profile("mastivibes"))
        XCTAssertEqual(parse("https://lokips.com/profile/@mastivibes"), .profile("mastivibes"))
    }

    func test_toolLinks() {
        XCTAssertEqual(parse("https://lokips.com/tool/tol_mrxjkpde_f3df6c07827e"),
                       .tool("tol_mrxjkpde_f3df6c07827e"))
        XCTAssertEqual(parse("https://www.lokips.com/tool/some-slug"), .tool("some-slug"))
    }

    func test_queryAndFragmentAreIgnored() {
        XCTAssertEqual(parse("https://lokips.com/post/pst_abc?utm_source=whatsapp"), .post("pst_abc"))
        XCTAssertEqual(parse("https://lokips.com/@bob#bio"), .profile("bob"))
    }

    // iOS has no Clubs screen, so club links aren't routed (they stay on the website).
    func test_clubLinksAreNoLongerRouted() {
        XCTAssertNil(parse("https://www.lokips.com/club/clb_abc"))
        XCTAssertNil(parse("https://lokips.com/club/some-slug/"))
        XCTAssertNil(parse("https://lokips.com/club"))
    }

    func test_unhandledPathsFallThroughToTheBrowser() {
        XCTAssertNil(parse("https://lokips.com/"))
        XCTAssertNil(parse("https://lokips.com/pricing"))
        XCTAssertNil(parse("https://lokips.com/post"))
        XCTAssertNil(parse("https://lokips.com/post/"))
        XCTAssertNil(parse("https://lokips.com/profile"))
        XCTAssertNil(parse("https://lokips.com/@"))
    }

    func test_otherHostsAreNeverClaimed() {
        XCTAssertNil(parse("https://lokips.com.evil.test/post/pst_abc"))
        XCTAssertNil(parse("https://evil.test/post/pst_abc"))
        XCTAssertNil(parse("https://corporateview.lokips.com/@bob"))
    }

    func test_hostsMatchTheEntitlement() {
        XCTAssertEqual(DeepLink.hosts, ["lokips.com", "www.lokips.com"])
    }
}
