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
