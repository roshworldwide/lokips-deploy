import XCTest
import UIKit
@testable import LokipsiOS

final class DesignSystemTests: XCTestCase {
    func test_interFontRegisters() {
        let families = UIFont.familyNames.filter { $0.localizedCaseInsensitiveContains("inter") }
        XCTAssertTrue(
            families.contains(where: { $0.caseInsensitiveCompare("Inter") == .orderedSame }),
            "Inter family should be registered. Inter-ish families: \(families)"
        )
        XCTAssertNotNil(
            UIFont(name: "Inter", size: 12),
            "UIFont(name: \"Inter\") should resolve. Names for family 'Inter': \(UIFont.fontNames(forFamilyName: "Inter"))"
        )
    }

    func test_jetBrainsMonoRegisters() {
        let families = UIFont.familyNames.filter { $0.localizedCaseInsensitiveContains("jetbrains") }
        XCTAssertFalse(families.isEmpty, "JetBrains Mono should be registered. Families: \(UIFont.familyNames.filter { $0.contains("Mono") })")
    }
}
