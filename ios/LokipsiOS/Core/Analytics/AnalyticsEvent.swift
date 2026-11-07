import Foundation

enum AnalyticsEvent: String, CaseIterable, Sendable {

    case signupStarted                  = "signup_started"
    case signupCompleted                = "signup_completed"
    case loginSucceeded                 = "login_succeeded"
    case loginFailed                    = "login_failed"
    case otpSent                        = "otp_sent"
    case otpVerified                    = "otp_verified"
    case otpFailed                      = "otp_failed"
    case passwordResetRequested         = "password_reset_requested"
    case passwordResetCompleted         = "password_reset_completed"
    case onboardingInterestsSaved       = "onboarding_interests_saved"
    case onboardingFollowsSaved         = "onboarding_follows_saved"
    case sessionStarted                 = "session_started"
    case sessionEnded                   = "session_ended"

    case feedViewed                     = "feed_viewed"
    case feedRefreshed                  = "feed_refreshed"
    case postCreated                    = "post_created"
    case postViewed                     = "post_viewed"
    case postLiked                      = "post_liked"
    case postUnliked                    = "post_unliked"
    case replyCreated                   = "reply_created"
    case postShared                     = "post_shared"
    case userFollowed                   = "user_followed"
    case userUnfollowed                 = "user_unfollowed"

    case videoStarted                   = "video_started"
    case videoWatched3s                 = "video_watched_3s"
    case videoCompleted                 = "video_completed"
    case videoLiked                     = "video_liked"
    case videoSwiped                    = "video_swiped"

    case wnSearchSubmitted              = "wn_search_submitted"
    case wnInsightShown                 = "wn_insight_shown"
    case wnGuidanceShown                = "wn_guidance_shown"
    case wnToolImpression               = "wn_tool_impression"
    case wnToolClicked                  = "wn_tool_clicked"
    case wnToolOpened                   = "wn_tool_opened"
    case wnToolUploaded                 = "wn_tool_uploaded"
    case wnCollaborationRequested       = "wn_collaboration_requested"
    case wnCollaborationAccepted        = "wn_collaboration_accepted"
    case wnLibraryOpened                = "wn_library_opened"

    case notificationReceived           = "notification_received"
    case notificationOpened             = "notification_opened"

    case paywallViewed                  = "paywall_viewed"
    case subscriptionStarted            = "subscription_started"
    case subscriptionCancelled          = "subscription_cancelled"
    case devhelpBookingStarted          = "devhelp_booking_started"
    case devhelpBookingSubmitted        = "devhelp_booking_submitted"
    case devhelpCallConnected           = "devhelp_call_connected"
    case devhelpCallCompleted           = "devhelp_call_completed"

    case searchPageOpened               = "search_page_opened"
    case globalSearchSubmitted          = "global_search_submitted"
    case searchTabChanged               = "search_tab_changed"
    case searchResultClicked            = "search_result_clicked"

    case profileViewed                  = "profile_viewed"
    case corporateViewOpened            = "corporate_view_opened"
    case resumeUploaded                 = "resume_uploaded"
    case resumeParseSucceeded           = "resume_parse_succeeded"
    case resumeParseFailed              = "resume_parse_failed"
    case zadranQuerySent                = "zadran_query_sent"

    case adImpression                   = "ad_impression"
    case adClicked                      = "ad_clicked"
    case toolPromoted                   = "tool_promoted"
    case creatorEligibilityReached      = "creator_eligibility_reached"
    case payoutRequested                = "payout_requested"

    /// Messages composer v2 (D1). No message text, caption, poll text, file
    /// name or anyone else's user id ever rides on these — `conversation_id`
    /// only, as Tracking v3 says.
    case composerPlusOpened             = "composer_plus_opened"
    case composerOptionTapped           = "composer_option_tapped"
    case cameraOpened                   = "camera_opened"
    case cameraCaptured                 = "camera_captured"
    case voiceRecordFinished            = "voice_record_finished"
    case mediaPermissionResult          = "media_permission_result"
    case pollComposerClosed             = "poll_composer_closed"

    /// Drops mentions, reshares and the profile ring (D2 of
    /// `Lokips_Mentions_Previews_Ring_iOS.md`). Ids and flags only — never a
    /// handle, a name or any text.
    /// The Drops viewer's options sheet and the report flow (D1 of
    /// `Lokips_Drops_Viewer_Menu_Report_iOS.md`). `drop_reported` itself is
    /// a server event, so the count is right even if the app is closed.
    case dropOptionsOpened              = "drop_options_opened"
    case dropOptionsAction              = "drop_options_action"
    case dropReportStarted              = "drop_report_started"
    case dropReportReasonSelected       = "drop_report_reason_selected"
    case dropReportAbandoned            = "drop_report_abandoned"
    case dropReportFailed               = "drop_report_failed"

    case dropMentionCardOpened          = "drop_mention_card_opened"
    case dropReshareStarted             = "drop_reshare_started"
    case dropReshareDiscarded           = "drop_reshare_discarded"
    case dropTagChipShown               = "drop_tag_chip_shown"
    case dropRingOpened                 = "drop_ring_opened"
    case profilePhotoViewed             = "profile_photo_viewed"

    /// The message actions overlay (D1 of
    /// `Lokips_Message_Actions_Reactions_iOS.md`).
    case messageActionsOpened           = "message_actions_opened"
    case messageActionSelected          = "message_action_selected"

    /// The new Settings & Privacy screen (D1 of `Lokips_Settings_iOS.md`).
    /// Keys, counts and screen ids only: never a search query, a typed
    /// value, a list member, an email or a code.
    case settingsOpened                 = "settings_opened"
    case settingsPageViewed             = "settings_page_viewed"
    case settingsSearchUsed             = "settings_search_used"
    case settingChanged                 = "setting_changed"
    case settingSaveFailed              = "setting_save_failed"
    case settingsV2Fallback             = "settings_v2_fallback"
    case privacyCheckupStarted          = "privacy_checkup_started"
    case privacyCheckupCompleted        = "privacy_checkup_completed"
    case privacyCheckupCardDismissed    = "privacy_checkup_card_dismissed"

    /// Private accounts v2 (C6): the locked list sheet or screen showed, and
    /// the Can't message alert showed.
    case privateListLockedShown         = "private_list_locked_shown"
    case messageBlockedPrivate          = "message_blocked_private"

    /// The side menu's Developer Consult row, which opens the sister site.
    case developerConsultOpened         = "developer_consult_opened"

    // Refer & User Fest (D1 of the pack).
    case referHubViewed                 = "refer_hub_viewed"
    case referPageViewed                = "refer_page_viewed"
    case referLinkShared                = "refer_link_shared"
    case referGiftsViewed               = "refer_gifts_viewed"
    case referClaimStarted              = "refer_claim_started"
    case referGiftRevealed              = "refer_gift_revealed"
    case referClaimFailed               = "refer_claim_failed"
    case referInviteSignup              = "refer_invite_signup"
    case referInvitedFollow             = "refer_invited_follow"

    case reportSubmitted                = "report_submitted"
    case userBlocked                    = "user_blocked"
    case shareExternal                  = "share_external"
    case appOpenedFromDeepLink          = "app_opened_from_deep_link"
    case apiError                       = "api_error"

    enum Priority: String, Sendable { case p0, p1, p2 }

    var priority: Priority {
        switch self {
        case .signupStarted, .signupCompleted, .loginSucceeded, .loginFailed,
             .otpSent, .otpVerified, .otpFailed, .passwordResetRequested,
             .passwordResetCompleted, .onboardingInterestsSaved,
             .onboardingFollowsSaved, .sessionStarted, .sessionEnded,
             .feedViewed, .feedRefreshed, .postCreated, .postViewed, .postLiked,
             .postUnliked, .replyCreated, .postShared, .userFollowed,
             .userUnfollowed,
             .videoStarted, .videoWatched3s, .videoCompleted, .videoLiked,
             .videoSwiped,
             .wnSearchSubmitted, .wnInsightShown, .wnGuidanceShown,
             .wnToolImpression, .wnToolClicked, .wnToolOpened, .wnToolUploaded,
             .wnCollaborationRequested, .wnCollaborationAccepted,
             .wnLibraryOpened,
             .notificationReceived, .notificationOpened,
             .paywallViewed, .subscriptionStarted, .subscriptionCancelled,
             .devhelpBookingStarted, .devhelpBookingSubmitted,
             .devhelpCallConnected, .devhelpCallCompleted:
            return .p0
        case .searchPageOpened, .globalSearchSubmitted, .searchTabChanged,
             .searchResultClicked,
             .profileViewed, .corporateViewOpened, .resumeUploaded,
             .resumeParseSucceeded, .resumeParseFailed, .zadranQuerySent,
             .adImpression, .adClicked, .toolPromoted,
             .creatorEligibilityReached, .payoutRequested:
            return .p1
        case .settingsOpened, .settingsPageViewed, .settingsSearchUsed,
             .settingChanged, .settingSaveFailed, .settingsV2Fallback,
             .privacyCheckupStarted,
             .privacyCheckupCompleted, .privacyCheckupCardDismissed,
             .privateListLockedShown, .messageBlockedPrivate,
             .developerConsultOpened,
             .referHubViewed, .referPageViewed, .referLinkShared, .referGiftsViewed,
             .referClaimStarted, .referGiftRevealed, .referClaimFailed,
             .referInviteSignup, .referInvitedFollow,
             .messageActionsOpened, .messageActionSelected,
             .dropOptionsOpened, .dropOptionsAction, .dropReportStarted,
             .dropReportReasonSelected, .dropReportAbandoned, .dropReportFailed,
             .dropMentionCardOpened, .dropReshareStarted, .dropReshareDiscarded,
             .dropTagChipShown, .dropRingOpened, .profilePhotoViewed,
             .composerPlusOpened, .composerOptionTapped, .cameraOpened,
             .cameraCaptured, .voiceRecordFinished, .mediaPermissionResult,
             .pollComposerClosed,
             .reportSubmitted, .userBlocked, .shareExternal,
             .appOpenedFromDeepLink, .apiError:
            return .p2
        }
    }
}
