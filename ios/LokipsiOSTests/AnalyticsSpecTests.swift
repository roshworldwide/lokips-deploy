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
        "ad_impression", "ad_clicked", "tool_promoted",
        "creator_eligibility_reached", "payout_requested",
    ]

    private let specP2: Set<String> = [
        "report_submitted", "user_blocked", "share_external",
        "app_opened_from_deep_link", "api_error",
        // Messages composer v2 (D1).
        // The side menu's Developer Consult row.
        "developer_consult_opened",
        // Refer & User Fest (D1).
        "refer_hub_viewed", "refer_page_viewed", "refer_link_shared", "refer_gifts_viewed",
        "refer_claim_started", "refer_gift_revealed", "refer_claim_failed",
        "refer_invite_signup", "refer_invited_follow",
        // The message actions overlay (D1).
        "message_actions_opened", "message_action_selected",
        // The Drops viewer's options and report flow (D1).
        "drop_options_opened", "drop_options_action", "drop_report_started",
        "drop_report_reason_selected", "drop_report_abandoned", "drop_report_failed",
        // Drops mentions, reshares and the profile ring (D2).
        "drop_mention_card_opened", "drop_reshare_started", "drop_reshare_discarded",
        "drop_tag_chip_shown", "drop_ring_opened", "profile_photo_viewed",
        "composer_plus_opened", "composer_option_tapped", "camera_opened",
        "camera_captured", "voice_record_finished", "media_permission_result",
        "poll_composer_closed",
        // The new Settings & Privacy screen (D1).
        "settings_opened", "settings_page_viewed", "settings_search_used",
        "setting_changed", "setting_save_failed", "settings_v2_fallback",
        "privacy_checkup_started",
        "privacy_checkup_completed", "privacy_checkup_card_dismissed",
        // Private accounts v2 (C6).
        "private_list_locked_shown", "message_blocked_private",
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

    /// A tripwire, not a specification: it fails whenever an event is added
    /// so that the lists above are kept in step. The numbers below were
    /// stale for weeks because no simulator runtime existed to run this on.
    func test_eventCountMatchesTheSpec() {
        XCTAssertEqual(specP0.count, 47)
        XCTAssertEqual(specP1.count, 15)
        XCTAssertEqual(specP2.count, 47)
        XCTAssertEqual(AnalyticsEvent.allCases.count, 109)
        XCTAssertEqual(specP0.count + specP1.count + specP2.count,
                       AnalyticsEvent.allCases.count,
                       "every event belongs to exactly one priority list")
    }
}
