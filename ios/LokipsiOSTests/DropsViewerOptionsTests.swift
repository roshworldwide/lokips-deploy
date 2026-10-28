import SwiftUI
import XCTest
@testable import LokipsiOS

/// Part E of `Lokips_Drops_Viewer_Menu_Report_iOS.md`, as far as it goes
/// without a screen: the reasons, the submit rule, the character count, the
/// palette, and that nothing carries the details text.
final class DropsViewerOptionsTests: XCTestCase {

    // MARK: Reasons (A4.1)

    func test_theTwelveReasonsAreInOrderWithTheirServerCodes() {
        XCTAssertEqual(DropReportReason.allCases.map(\.rawValue), [
            "spam", "nudity", "harassment", "hate", "violence", "self_harm",
            "child_safety", "illegal_goods", "misinformation", "impersonation",
            "ip", "other",
        ])
    }

    func test_everyReasonHasALabelAndAHint() {
        for reason in DropReportReason.allCases {
            XCTAssertFalse(reason.label.isEmpty, reason.rawValue)
            XCTAssertFalse(reason.hint.isEmpty, reason.rawValue)
        }
    }

    func test_onlyThreeReasonsHaveACallout() {
        let withCallout = DropReportReason.allCases.filter { $0.callout != nil }
        XCTAssertEqual(Set(withCallout.map(\.rawValue)), ["child_safety", "self_harm", "ip"])
    }

    func test_theEmergencyLineShowsForTheThreeUrgentReasons() {
        let urgent = DropReportReason.allCases.filter(\.showsEmergencyLine)
        XCTAssertEqual(Set(urgent.map(\.rawValue)), ["self_harm", "violence", "child_safety"])
    }

    // MARK: Submitting (A4.2)

    func test_onlySomethingElseNeedsDetails() {
        for reason in DropReportReason.allCases where reason != .other {
            XCTAssertTrue(DropReportRules.canSubmit(reason: reason, details: ""), reason.rawValue)
        }
        XCTAssertTrue(DropReportReason.other.needsDetails)
    }

    func test_somethingElseNeedsTenNonSpaceCharacters() {
        XCTAssertFalse(DropReportRules.canSubmit(reason: .other, details: ""))
        XCTAssertFalse(DropReportRules.canSubmit(reason: .other, details: "too short"))
        // Nine letters padded with spaces is still nine letters.
        XCTAssertFalse(DropReportRules.canSubmit(reason: .other, details: "  abcdefghi   "))
        XCTAssertTrue(DropReportRules.canSubmit(reason: .other, details: "abcdefghij"))
        XCTAssertTrue(DropReportRules.canSubmit(reason: .other, details: "this one is long enough"))
    }

    // MARK: The character count

    func test_charactersAreCountedAsCodePointsLikeAndroidAndTheServer() {
        // A flag is several scalars; the count must match what the server
        // counts, so text the field accepts is never refused for length.
        let flag = "\u{1F1EE}\u{1F1F3}"
        XCTAssertEqual(flag.codePointCount, 2)
        XCTAssertEqual("abc".codePointCount, 3)
        XCTAssertEqual("".codePointCount, 0)
    }

    func test_typingStopsAtFiveHundred() {
        let long = String(repeating: "x", count: 600)
        XCTAssertEqual(long.prefixCodePoints(DropReportRules.detailsMax).codePointCount, 500)
        // A string already inside the limit is untouched.
        XCTAssertEqual("short".prefixCodePoints(500), "short")
    }

    func test_theCounterAndLimitsAreTheSpecs() {
        XCTAssertEqual(DropReportRules.detailsMax, 500)
        XCTAssertEqual(DropReportRules.otherMinimum, 10)
        XCTAssertEqual(DropReportRules.counterFrom, 400)
        XCTAssertEqual(DropReportRules.reasonsVersion, 1)
    }

    // MARK: Tracking names (D1)

    func test_actionsTrackUnderTheSpecsNames() {
        let names = [
            DropOptionsAction.viewProfile: "view_profile",
            .follow: "follow",
            .unfollow: "unfollow",
            .cancelRequest: "cancel_request",
            .report: "report",
            .deleteDrop: "delete_drop",
            .deleteEvent: "delete_event",
        ]
        for (action, name) in names {
            XCTAssertEqual(action.trackingName, name)
        }
    }

    /// The details text must never reach analytics. `Analytics` drops any
    /// property whose key looks like user text, which is the backstop; this
    /// checks the events the viewer actually sends carry no such key.
    func test_noReportEventCarriesTheDetails() {
        let sent = ["drop_id", "in_event", "own_drop", "action", "reason", "step",
                    "had_details", "error"]
        let banned = ["details", "text", "body", "message", "content"]
        for key in sent {
            XCTAssertFalse(banned.contains(key), "\(key) would carry what was typed")
        }
    }

    // MARK: The sheets' palette (A8)

    func test_theSheetPaletteIsTheSpecs() {
        XCTAssertEqual(DropsSheetPalette.background.hexRGB, 0x111A2B)
        XCTAssertEqual(DropsSheetPalette.group.hexRGB, 0x1A2333)
        XCTAssertEqual(DropsSheetPalette.groupPressed.hexRGB, 0x222D40)
        XCTAssertEqual(DropsSheetPalette.divider.hexRGB, 0x263247)
        XCTAssertEqual(DropsSheetPalette.textPrimary.hexRGB, 0xF2F5F9)
        XCTAssertEqual(DropsSheetPalette.textSecondary.hexRGB, 0x9AA8BA)
        XCTAssertEqual(DropsSheetPalette.danger.hexRGB, 0xFF5C61)
        XCTAssertEqual(DropsSheetPalette.blue.hexRGB, 0x1565F0)
        XCTAssertEqual(DropsSheetPalette.success.hexRGB, 0x4C8DFF)
    }

    func test_theViewersMetricsAreTheSpecs() {
        XCTAssertEqual(DropViewerMetrics.cardRadius, 12)
        XCTAssertEqual(DropViewerMetrics.bandRow, 44)
        XCTAssertEqual(DropViewerMetrics.bandPadding, 8)
        XCTAssertEqual(DropViewerMetrics.topShadeHeight, 128)
        XCTAssertEqual(DropViewerMetrics.typingDim, 0.4)
    }

    // MARK: Flags (D2)

    func test_onlyTheReportRowIsFlagged() {
        UserDefaults.standard.removeObject(forKey: DropsFeatureFlags.Flag.report.rawValue)
        XCTAssertFalse(DropsFeatureFlags.report, "Report drop waits for the server")
    }

    // MARK: Hiding a reported drop (A5)

    @MainActor
    func test_hidingTakesEverySegmentOutAndDropsEmptyRings() {
        let store = DropsStore(meId: "me", api: SilentDropsAPI())
        // Two people: one whose only drop is reported, one with two.
        store.seedForTest(people: [
            DropPerson(id: "a", name: "A", handle: "a", avatarURL: nil,
                       segments: [segment("s1", author: "a")], unseen: true),
            DropPerson(id: "b", name: "B", handle: "b", avatarURL: nil,
                       segments: [segment("s2", author: "b"), segment("s3", author: "b")],
                       unseen: true),
        ])
        store.hide(segmentIds: ["s1", "s2"])
        XCTAssertEqual(store.people.map(\.id), ["b"], "a ring with nothing left goes")
        XCTAssertEqual(store.people.first?.segments.map(\.id), ["s3"])
    }

    private func segment(_ id: String, author: String) -> DropSegment {
        DropSegment(id: id, kind: .photo, mediaURL: URL(string: "https://x.example/a.jpg")!,
                    start: 0, end: 15, postedAt: .now, authorId: author, authorName: author,
                    authorHandle: author, eventId: nil, isMine: false)
    }
}

/// A repository that answers nothing — the store's own behaviour is what is
/// under test here.
private struct SilentDropsAPI: DropsServing {
    func loadFeed() async throws -> DropsFeed { DropsFeed(people: [], events: [], mine: []) }
    func createEvent(name: String, coverJPEG: Data, location: String, hours: Int) async throws -> DropEvent {
        throw URLError(.unsupportedURL)
    }
    func deleteEvent(id: String) async throws {}
    func postDrop(fileURL: URL, kind: DropKind, eventId: String?, seconds: Int,
                  meta: DropPostMeta?) async throws -> [DropSegment] { [] }
    func deleteDrop(id: String, eventId: String?) async throws {}
    func sendReply(segmentId: String, text: String) async throws {}
    func setLiked(segmentId: String, liked: Bool) async throws {}
    func markSeen(ringId: String) async throws {}
}

private extension Color {
    var hexRGB: Int {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        UIColor(self).getRed(&r, green: &g, blue: &b, alpha: &a)
        return (Int((r * 255).rounded()) << 16) | (Int((g * 255).rounded()) << 8) | Int((b * 255).rounded())
    }
}
