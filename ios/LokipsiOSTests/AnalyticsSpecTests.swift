import XCTest
@testable import LokipsiOS

final class AnalyticsSpecTests: XCTestCase {

    private let specP0: Set<String> = [
        "signup_started", "signup_completed", "login_succeeded", "login_failed",
        "otp_sent", "otp_verified", "otp_failed", "password_reset_requested",
        "password_reset_completed", "onboarding_interests_saved",
        "onboarding_follows_saved", "session_started", "session_ended",
        "feed_viewed", "feed_refreshed", "post_created", "post_viewed",
        "post_liked", "post_unliked", "reply_created", "post_shared",
        "user_followed", "user_unfollowed",
        "video_started", "video_watched_3s", "video_completed", "video_liked",
        "video_swiped",
        "wn_search_submitted", "wn_insight_shown", "wn_guidance_shown",
        "wn_tool_impression", "wn_tool_clicked", "wn_tool_opened",
        "wn_tool_uploaded", "wn_collaboration_requested",
        "wn_collaboration_accepted", "wn_library_opened",
        "notification_received", "notification_opened",
        "paywall_viewed", "subscription_started", "subscription_cancelled",
        "devhelp_booking_started", "devhelp_booking_submitted",
        "devhelp_call_connected", "devhelp_call_completed",
    ]

    private let specP1: Set<String> = [
        "search_page_opened", "global_search_submitted", "search_tab_changed",
        "search_result_clicked",
        "profile_viewed", "corporate_view_opened", "resume_uploaded",
        "resume_parse_succeeded", "resume_parse_failed", "zadran_query_sent",
        "club_opened", "club_joined", "club_post_created",
        "ad_impression", "ad_clicked", "tool_promoted",
        "creator_eligibility_reached", "payout_requested",
    ]

    private let specP2: Set<String> = [
        "report_submitted", "user_blocked", "share_external",
        "app_opened_from_deep_link", "api_error",
    ]

    func test_everySpecEventExists() {
        let implemented = Set(AnalyticsEvent.allCases.map(\.rawValue))
        let missing = specP0.union(specP1).union(specP2).subtracting(implemented)
        XCTAssertTrue(missing.isEmpty, "Events in the spec but not implemented: \(missing.sorted())")
    }

    func test_noEventsBeyondTheSpec() {
        let implemented = Set(AnalyticsEvent.allCases.map(\.rawValue))
        let extra = implemented.subtracting(specP0.union(specP1).union(specP2))
        XCTAssertTrue(extra.isEmpty, "Events implemented but not in the spec: \(extra.sorted())")
    }

    func test_prioritiesMatchTheSpec() {
        for e in AnalyticsEvent.allCases {
            let expected: AnalyticsEvent.Priority =
                specP0.contains(e.rawValue) ? .p0 : (specP1.contains(e.rawValue) ? .p1 : .p2)
            XCTAssertEqual(e.priority, expected, "\(e.rawValue) is classified \(e.priority.rawValue)")
        }
    }

    func test_namesAreSnakeCase() {
        for e in AnalyticsEvent.allCases {
            XCTAssertEqual(e.rawValue, e.rawValue.lowercased(), "\(e.rawValue) is not lowercase")
            XCTAssertNil(e.rawValue.rangeOfCharacter(from: CharacterSet(charactersIn: " -")),
                         "\(e.rawValue) must use underscores")
        }
    }

    func test_eventCountMatchesTheSpec() {
        XCTAssertEqual(specP0.count, 47)
        XCTAssertEqual(specP1.count, 18)
        XCTAssertEqual(specP2.count, 5)
        XCTAssertEqual(AnalyticsEvent.allCases.count, 70)
    }
}
