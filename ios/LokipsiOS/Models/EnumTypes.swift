import Foundation

enum UserType: String, Codable, CaseIterable, Sendable {
    case individual
    case company
    /// Decode-only. iOS no longer has Clubs, but the server's `users.type`
    /// still allows it, and dropping the case would fail the whole User decode.
    case club
}

/// The subscription plan. This is the badge spec's `Plan` under the name
/// this app has always used — `free` is its `basic`, and the wire accepts
/// either spelling.
enum SubscriptionTier: String, Codable, CaseIterable, Sendable {
    case free
    case portfolio
    case bureaucrat

    /// An unknown plan is no plan: a value from a tier this build has never
    /// heard of must show no badge, not fail the whole person's decode.
    init(from decoder: Decoder) throws {
        let raw = (try? decoder.singleValueContainer().decode(String.self)) ?? ""
        switch raw {
        case "basic": self = .free
        default: self = SubscriptionTier(rawValue: raw) ?? .free
        }
    }

    /// A plan from a wire field that isn't decoded as this type.
    init(raw: String?) {
        switch raw {
        case "basic": self = .free
        default: self = SubscriptionTier(rawValue: raw ?? "") ?? .free
        }
    }

    /// What a screen reader says after the name, or nil for no badge (A7).
    var planLabel: String? {
        self == .free ? nil : "\(rawValue.capitalized) plan"
    }

    var showsBadge: Bool { self != .free }
}

enum ReplyPermission: String, Codable, CaseIterable, Sendable {
    case everyone
    case following
    case mentioned
    case verified
}

enum PostMediaType: String, Codable, Sendable {
    case image
    case video
}

enum NotificationType: String, Codable, Sendable {
    case follow
    case followRequest = "follow_request"
    case followAccepted = "follow_accepted"
    case like
    case repost
    case reply
    case message
    case collaborationRequest = "collaboration_request"
    case collaborationAccepted = "collaboration_accepted"
    case collaborationInvite = "collaboration_invite"
    case toolLike = "tool_like"
    case toolVersion = "tool_version"
    case toolVersionApproved = "tool_version_approved"
    case toolVersionRejected = "tool_version_rejected"
    case resumeParseFailed = "resume_parse_failed"
    case subscriptionCancelled = "subscription_cancelled"
    /// Someone's Mention sticker named you in their drop (sent from Android's composer).
    case dropMention = "drop_mention"

    // ── Transient: delivered as a push, never kept in the in-app list ───────
    /// Marketing / lifecycle campaigns (all 32 share this one type).
    case campaign
    /// Cron-generated engagement nudges.
    case postLowReach = "post_low_reach"
    case collabPending = "collab_pending"
    /// Server-internal bookkeeping row, never meant for a human.
    case videoFollowDispatched = "video_follow_dispatched"

    // Refer & User Fest: pushes only (C10), so no row in Activity.
    case referFriendJoined = "refer_friend_joined"
    case referFriendFollowed = "refer_friend_followed"
    case referReady = "refer_ready"
    case referGiftSent = "refer_gift_sent"
    case unknown

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = NotificationType(rawValue: raw) ?? .unknown
    }

    /// Does this belong in the in-app Notifications list?
    ///
    /// The backend keeps engagement pushes in the SAME `notifications` table as
    /// real activity and never expires them, so the client decides what stays.
    /// Activity somebody performed — a follow, a message, a repost, anything on
    /// the Web Network — stays. Campaigns and cron nudges are push-only: they
    /// are shown once as a banner and must not linger in the list.
    ///
    /// `.unknown` is treated as transient so a type this build doesn't model
    /// can never render as the placeholder "You have a new notification". The
    /// trade-off is deliberate: a NEW backend type stays invisible until it is
    /// added above, which is far better than showing everyone a blank row.
    var persistsInApp: Bool {
        switch self {
        case .follow, .followRequest, .followAccepted,
             .like, .repost, .reply, .message,
             .collaborationRequest, .collaborationAccepted, .collaborationInvite,
             .toolLike, .toolVersion, .toolVersionApproved, .toolVersionRejected,
             .resumeParseFailed, .subscriptionCancelled, .dropMention:
            return true
        case .referFriendJoined, .referFriendFollowed, .referReady, .referGiftSent,
             .campaign, .postLowReach, .collabPending, .videoFollowDispatched, .unknown:
            return false
        }
    }
}

enum AdCampaignType: String, Codable, CaseIterable, Sendable {
    case socialFeed = "social_feed"
    case webNetwork = "web_network"
    case videos
    /// Decode-only. iOS no longer has Clubs, so it can't create this type,
    /// but campaigns made earlier or on another platform still arrive here.
    case clubs
    case financeOffice = "finance_office"
    case profile

    /// Placements the campaign wizard offers.
    static let creatable: [AdCampaignType] = allCases.filter { $0 != .clubs }
}

enum AdGoal: String, Codable, CaseIterable, Sendable {
    case profileVisit = "profile_visit"
    case websiteVisit = "website_visit"
    case message
}

enum AdStatus: String, Codable, CaseIterable, Sendable {
    case active
    case paused
    case draft
}

enum SupportTicketType: String, Codable, CaseIterable, Sendable {
    case general
    case bug
    case account
    case billing
    case business
    case support
}
