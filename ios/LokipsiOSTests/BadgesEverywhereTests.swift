import SwiftUI
import XCTest
@testable import LokipsiOS

/// Part E of `Lokips_Badges_Everywhere_iOS.md`, as far as it goes without a
/// screen: decoding, the shared size rule, the inline sentence, and that no
/// badge is ever a character.
@MainActor
final class BadgesEverywhereTests: XCTestCase {

    private let decoder = JSONDecoder()

    // MARK: - 1. Decoding

    func test_aPersonWithoutTheFieldsIsPlain() throws {
        let stub = try decoder.decode(UserStub.self, from: Data("""
        {"id":"usr_1","name":"Riya","username":"riya"}
        """.utf8))
        XCTAssertFalse(stub.verified)
        XCTAssertEqual(stub.plan, .free)
        XCTAssertNil(stub.plan.planLabel, "Basic has no badge and no label")
    }

    func test_anUnknownPlanIsBasic() throws {
        let stub = try decoder.decode(UserStub.self, from: Data("""
        {"id":"usr_1","name":"Riya","username":"riya","subscriptionTier":"gold","isVerified":true}
        """.utf8))
        XCTAssertEqual(stub.plan, .free, "a tier this build doesn't know shows no badge")
        XCTAssertTrue(stub.verified, "and doesn't take the seal down with it")
    }

    func test_basicIsAcceptedAsAnAliasForFree() throws {
        let stub = try decoder.decode(UserStub.self, from: Data("""
        {"id":"usr_1","name":"Riya","username":"riya","subscriptionTier":"basic"}
        """.utf8))
        XCTAssertEqual(stub.plan, .free)
        XCTAssertEqual(SubscriptionTier(raw: "basic"), .free)
        XCTAssertEqual(SubscriptionTier(raw: nil), .free)
        XCTAssertEqual(SubscriptionTier(raw: "bureaucrat"), .bureaucrat)
    }

    func test_knownPlansDecodeAndLabel() throws {
        for (wire, tier, label) in [("portfolio", SubscriptionTier.portfolio, "Portfolio plan"),
                                    ("bureaucrat", .bureaucrat, "Bureaucrat plan")] {
            let stub = try decoder.decode(UserStub.self, from: Data("""
            {"id":"u","name":"n","username":"n","subscriptionTier":"\(wire)"}
            """.utf8))
            XCTAssertEqual(stub.plan, tier)
            XCTAssertEqual(stub.plan.planLabel, label)
            XCTAssertTrue(stub.plan.showsBadge)
        }
    }

    func test_savedAccountsKeepTheirBadges() throws {
        let saved = try decoder.decode(SavedAccount.self, from: Data("""
        {"id":"u","token":"t","name":"Bapu","username":"bapu",
         "isVerified":true,"plan":"bureaucrat"}
        """.utf8))
        XCTAssertTrue(saved.verified)
        XCTAssertEqual(saved.tier, .bureaucrat)

        // One saved before this shipped still decodes, with no badges.
        let old = try decoder.decode(SavedAccount.self, from: Data("""
        {"id":"u","token":"t","name":"Bapu","username":"bapu"}
        """.utf8))
        XCTAssertFalse(old.verified)
        XCTAssertEqual(old.tier, .free)
    }

    func test_dropsPeopleCarryBadges() throws {
        let segment = try decoder.decode(DropSegment.self, from: Data("""
        {"id":"d","kind":"photo","mediaURL":"https://cdn.example/a.jpg","start":0,"end":15,
         "postedAt":780000000,"authorId":"u","authorName":"Bapu","authorHandle":"bapu",
         "eventId":null,"isMine":false,"authorIsVerified":true,"authorPlan":"portfolio"}
        """.utf8))
        XCTAssertTrue(segment.authorIsVerified)
        XCTAssertEqual(segment.authorPlan, .portfolio)
    }

    // MARK: - 2/3. One size rule for both badges

    func test_bothBadgesShareOneSize() {
        for size in [CGFloat(28), 17, 16, 15, 14] {
            let font = NameFont.lokips(size, .semibold)
            // The verified seal and the plan badge are handed the same number.
            XCTAssertEqual(font.badgeSize, max(13, ((size * 0.88) * 2).rounded() / 2),
                           "at \(size)")
        }
    }

    // MARK: - 6. The inline sentence (A5)

    func test_theSentenceSplitsAtTheFirstName() {
        var note = notification(type: .like, name: "Bapu Seth")
        XCTAssertEqual(note.actorName, "Bapu Seth")
        XCTAssertEqual(note.summaryAfterActor, " liked your post")

        // A line that doesn't start with the name keeps its whole summary,
        // and the row then draws it without badges rather than guessing.
        note = notification(type: .subscriptionCancelled, name: "Bapu Seth")
        XCTAssertNil(note.summaryAfterActor)
    }

    func test_voiceOverReadsTheBadgesAsWords() {
        XCTAssertEqual(
            spokenName("Bapu Seth", isVerified: true, plan: .bureaucrat),
            "Bapu Seth, Verified, Bureaucrat plan"
        )
        XCTAssertEqual(spokenName("Riya", isVerified: false, plan: .free), "Riya")
        XCTAssertEqual(spokenName("Riya", isVerified: true, plan: .free), "Riya, Verified")
    }

    // MARK: - 7. Copy-proof

    func test_noBadgeIsEverACharacter() throws {
        let forbidden: [Character] = ["\u{1F451}", "\u{2654}", "\u{2655}", "\u{265A}",
                                      "\u{265B}", "\u{1F6E1}", "\u{1F3C5}", "\u{1F396}",
                                      "\u{1F48E}", "\u{2713}", "\u{2714}", "\u{2705}"]
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("LokipsiOS")
        let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }
            .filter { ["swift", "strings", "xcstrings"].contains($0.pathExtension) } ?? []
        XCTAssertFalse(files.isEmpty)
        var offenders: [String] = []
        for file in files {
            guard let text = try? String(contentsOf: file, encoding: .utf8) else { continue }
            if text.contains(where: { forbidden.contains($0) }) {
                offenders.append(file.lastPathComponent)
            }
        }
        XCTAssertTrue(offenders.isEmpty, "a badge must never be a character: \(offenders)")
    }

    func test_crownsAreRefusedInDisplayNames() {
        for name in ["Bapu \u{1F451}", "Bapu \u{2654}", "Bapu \u{1F6E1}",
                     "Bapu \u{1F3C5}", "Bapu \u{1F48E}"] {
            XCTAssertEqual(DisplayNameRules.refusal(for: name),
                           "Names can't include check marks or badge symbols.", name)
        }
        XCTAssertNil(DisplayNameRules.refusal(for: "Bapu Seth"))
    }

    // MARK: Helpers

    private func notification(type: NotificationType, name: String) -> LokipsNotification {
        var payload = LokipsNotification.Payload()
        payload.userName = name
        return LokipsNotification(id: "n", type: type, payload: payload,
                                  isRead: false, createdAt: 1)
    }
}
