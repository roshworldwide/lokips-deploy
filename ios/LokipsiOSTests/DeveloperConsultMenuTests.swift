import SwiftUI
import XCTest
@testable import LokipsiOS

/// The side menu's Developer Consult row, in place of Services.
@MainActor
final class DeveloperConsultMenuTests: XCTestCase {

    /// 1 and 2: Services is gone and the new row is between Executive Room
    /// and More. `moreRow` is drawn after `items`, so being last in `items`
    /// is being directly above More.
    func test_theMenuOffersDeveloperConsultWhereServicesWas() throws {
        let labels = try drawerLabels()
        XCTAssertFalse(labels.contains("Services"))
        XCTAssertEqual(labels.last, "Developer Consult")
        let executive = try XCTUnwrap(labels.firstIndex(of: "Executive Room"))
        let consult = try XCTUnwrap(labels.firstIndex(of: "Developer Consult"))
        XCTAssertEqual(consult, executive + 1)
    }

    /// 4: the rows either side of the change are untouched.
    func test_theOtherRowsAreUnchanged() throws {
        XCTAssertEqual(try drawerLabels(), [
            "Social", "Clips", "Web Network", "Messages", "Profile",
            "Saved", "Notifications", "Executive Room", "Developer Consult",
        ])
    }

    /// 3: the link, with the UTM tags the site reads.
    func test_theLinkCarriesItsCampaignTags() throws {
        let url = AppLinks.developerConsult
        XCTAssertEqual(url.scheme, "https")
        XCTAssertEqual(url.host, "developerhelp.lokips.com")
        let items = try XCTUnwrap(
            URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        )
        let query = Dictionary(uniqueKeysWithValues: items.map { ($0.name, $0.value) })
        XCTAssertEqual(query["utm_source"], "lokips_app")
        XCTAssertEqual(query["utm_medium"], "side_menu")
        XCTAssertEqual(query["utm_campaign"], "developer_consult")
    }

    func test_theSheetsTintIsLokipsBlue() {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        AppLinks.developerConsultTint.getRed(&r, green: &g, blue: &b, alpha: &a)
        XCTAssertEqual(Int((r * 255).rounded()), 0x15)
        XCTAssertEqual(Int((g * 255).rounded()), 0x65)
        XCTAssertEqual(Int((b * 255).rounded()), 0xF0)
    }

    /// The row's icon is in the catalog, as a template so it tints with the
    /// others.
    func test_theIconIsATemplateAsset() throws {
        let image = try XCTUnwrap(UIImage(named: "DeveloperConsult"),
                                  "DeveloperConsult is missing from Assets.xcassets")
        XCTAssertEqual(image.renderingMode, .alwaysTemplate)
    }

    /// 5: nothing removed the Services screen itself, only the way in.
    func test_theServicesScreenStillExists() {
        XCTAssertTrue(MoreRoute.allCasesForTest.contains(.services),
                      "the route stays; only the menu row went")
    }

    // MARK: Helpers

    /// The drawer's labels, read off the view's own list.
    private func drawerLabels() throws -> [String] {
        NavDrawer(onNavigate: { _ in }, onClose: {}).menuLabelsForTest
    }
}
