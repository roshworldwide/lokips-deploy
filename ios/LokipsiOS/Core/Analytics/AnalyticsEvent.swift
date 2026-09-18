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

    case clubOpened                     = "club_opened"
    case clubJoined                     = "club_joined"
    case clubPostCreated                = "club_post_created"
    case adImpression                   = "ad_impression"
    case adClicked                      = "ad_clicked"
    case toolPromoted                   = "tool_promoted"
    case creatorEligibilityReached      = "creator_eligibility_reached"
    case payoutRequested                = "payout_requested"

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
             .clubOpened, .clubJoined, .clubPostCreated,
             .adImpression, .adClicked, .toolPromoted,
             .creatorEligibilityReached, .payoutRequested:
            return .p1
        case .reportSubmitted, .userBlocked, .shareExternal,
             .appOpenedFromDeepLink, .apiError:
            return .p2
        }
    }
}
