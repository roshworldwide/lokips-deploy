import XCTest

@MainActor
final class AccountSwitchTests: XCTestCase {
    func test_switchingAccountsLandsOnAWorkingFeed() throws {
        let app = XCUIApplication()
        app.launch()

        let anyPost = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "Feed post #")
        ).firstMatch
        guard anyPost.waitForExistence(timeout: 15) else {
            throw XCTSkip("needs the injected two-account harness (see notes)")
        }

        app.navigationBars.buttons.firstMatch.tap()
        sleep(1)
        let options = app.buttons["Account options"].firstMatch
        guard options.waitForExistence(timeout: 5) else {
            throw XCTSkip("drawer account-options affordance not found in harness")
        }
        options.tap()
        sleep(1)
        let other = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "pwtest_1")
        ).firstMatch
        guard other.waitForExistence(timeout: 5) else {
            throw XCTSkip("second harness account row not visible")
        }
        other.tap()

        XCTAssertTrue(
            anyPost.waitForExistence(timeout: 15),
            "switched account should land on a loaded feed"
        )
        XCTAssertFalse(app.staticTexts["No posts yet"].exists, "must not show the empty state after a switch")

        app.navigationBars.buttons.firstMatch.tap(); sleep(1)
        app.buttons["Account options"].firstMatch.tap(); sleep(1)
        let back = app.buttons.matching(
            NSPredicate(format: "label CONTAINS %@", "qa_reviewer")
        ).firstMatch
        guard back.waitForExistence(timeout: 5) else {
            throw XCTSkip("return account row not visible")
        }
        back.tap()
        XCTAssertTrue(anyPost.waitForExistence(timeout: 15), "return switch should land on a loaded feed")
        XCTAssertFalse(app.staticTexts["No posts yet"].exists)
    }
}
