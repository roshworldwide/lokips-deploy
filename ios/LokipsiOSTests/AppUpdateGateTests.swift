import SwiftUI
import XCTest
@testable import LokipsiOS

/// Every update is mandatory (`AppUpdateGate`): the rule, and the version
/// numbers it compares.
final class AppUpdateGateTests: XCTestCase {

    private func store(_ version: String, needs os: String? = "17.0") -> AppUpdateGate.StoreVersion {
        AppUpdateGate.StoreVersion(version: version, minimumOsVersion: os, storeURL: nil)
    }

    func test_versionsCompareNumberByNumber() {
        XCTAssertTrue(AppVersion.isOlder("1.0.9", than: "1.0.20"))
        XCTAssertTrue(AppVersion.isOlder("1.0.20", than: "1.0.21"))
        XCTAssertTrue(AppVersion.isOlder("1.0.21", than: "1.1"))
        XCTAssertFalse(AppVersion.isOlder("1.0.21", than: "1.0.21"))
        XCTAssertFalse(AppVersion.isOlder("1.0", than: "1.0.0"))
        XCTAssertFalse(AppVersion.isOlder("2.0", than: "1.9.9"))
    }

    func test_onlyRealVersionNumbersCount() {
        XCTAssertTrue(AppVersion.isValid("1.0.21"))
        XCTAssertTrue(AppVersion.isValid("2"))
        XCTAssertFalse(AppVersion.isValid(""))
        XCTAssertFalse(AppVersion.isValid("1..2"))
        XCTAssertFalse(AppVersion.isValid("1.0.21-beta"))
    }

    func test_anOlderCopyMustUpdate() {
        XCTAssertTrue(AppUpdateGate.mustUpdate(installed: "1.0.20", os: "18.2.0", store: store("1.0.21")))
        XCTAssertTrue(AppUpdateGate.mustUpdate(installed: "1.0.9", os: "17.0.0", store: store("1.0.10")))
    }

    func test_theLiveVersionAndNewerCarryOn() {
        // The live version itself, and a review or TestFlight build ahead of it.
        XCTAssertFalse(AppUpdateGate.mustUpdate(installed: "1.0.21", os: "18.2.0", store: store("1.0.21")))
        XCTAssertFalse(AppUpdateGate.mustUpdate(installed: "1.0.22", os: "18.2.0", store: store("1.0.21")))
    }

    func test_unknownIsOpen() {
        XCTAssertFalse(AppUpdateGate.mustUpdate(installed: "1.0.1", os: "18.2.0", store: nil))
    }

    func test_aDeviceThatCantInstallTheUpdateCarriesOn() {
        XCTAssertFalse(AppUpdateGate.mustUpdate(installed: "1.0.20", os: "17.6.1", store: store("1.0.21", needs: "18.0")))
        XCTAssertTrue(AppUpdateGate.mustUpdate(installed: "1.0.20", os: "18.0.0", store: store("1.0.21", needs: "18.0")))
        XCTAssertTrue(AppUpdateGate.mustUpdate(installed: "1.0.20", os: "18.0.0", store: store("1.0.21", needs: nil)))
    }

    func test_everyRequestSaysWhichVersionIsAsking() {
        var request = URLRequest(url: URL(string: "https://api.lokips.com/api/v1/feed")!)
        AppUpdateGate.stampVersion(&request)
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-App-Version"), AppUpdateGate.installedVersion)
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-App-Platform"), "ios")
        XCTAssertNotNil(request.value(forHTTPHeaderField: "X-OS-Version"))
    }
}

/// The alert itself: it has to be on screen whenever the page is, or the page
/// is a dead end, and gone whenever the page is, or it blocks an app that's
/// allowed to open.
@MainActor
final class UpdateRequiredAlertTests: XCTestCase {
    private var window: UIWindow?

    override func tearDown() async throws {
        window?.isHidden = true
        window = nil
    }

    private func makeRoot() throws -> UIHostingController<AnyView> {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let root = UIHostingController(rootView: AnyView(Color.clear))
        let window = UIWindow(windowScene: scene)
        window.rootViewController = root
        window.makeKeyAndVisible()
        self.window = window
        return root
    }

    private var page: AnyView {
        AnyView(UpdateRequiredView(storeURL: URL(string: "https://apps.apple.com/app/id6795841896")!))
    }

    private func waitUntil(_ what: String, _ condition: () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(10)
        while !condition() {
            guard Date() < deadline else { return XCTFail("never: \(what)") }
            try await Task.sleep(for: .milliseconds(50))
        }
    }

    func test_itHasOneButtonAndNoWayPast() async throws {
        let root = try makeRoot()
        root.rootView = page
        try await waitUntil("the alert came up") { root.presentedViewController is UIAlertController }
        let alert = try XCTUnwrap(root.presentedViewController as? UIAlertController)
        XCTAssertEqual(alert.title, "Update Required")
        XCTAssertEqual(alert.actions.map(\.title), ["Update"])
        XCTAssertEqual(alert.actions.first?.style, .default)
    }

    func test_itComesBackWhenItsGone() async throws {
        let root = try makeRoot()
        root.rootView = page
        try await waitUntil("the alert came up") { root.presentedViewController is UIAlertController }
        let first = root.presentedViewController
        first?.dismiss(animated: false)
        try await waitUntil("the alert came back") {
            root.presentedViewController is UIAlertController && root.presentedViewController !== first
        }
    }

    func test_aPresentationInTheWayOnlyDelaysIt() async throws {
        let root = try makeRoot()
        let inTheWay = UIViewController()
        root.present(inTheWay, animated: false)
        root.rootView = page
        try await Task.sleep(for: .seconds(1.5))
        XCTAssertTrue(root.presentedViewController === inTheWay, "the alert jumped the queue")
        inTheWay.dismiss(animated: false)
        try await waitUntil("the alert came up after it") { root.presentedViewController is UIAlertController }
    }

    func test_itLeavesWithThePage() async throws {
        let root = try makeRoot()
        root.rootView = page
        try await waitUntil("the alert came up") { root.presentedViewController is UIAlertController }
        root.rootView = AnyView(Color.clear)
        try await waitUntil("the alert left") { root.presentedViewController == nil }
        // And it stays gone.
        try await Task.sleep(for: .seconds(1.5))
        XCTAssertNil(root.presentedViewController)
    }
}
