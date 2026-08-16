import Foundation

/// User type. Mirrors backend `users.type`.
enum UserType: String, Codable, CaseIterable, Sendable {
    case individual
    case company
    case club
}

/// Premium subscription tier. Mirrors `users.subscription_tier`.
enum SubscriptionTier: String, Codable, CaseIterable, Sendable {
    case free
    case portfolio
    case bureaucrat
}

/// Reply permission on a post. Mirrors `posts.reply_permission`.
enum ReplyPermission: String, Codable, CaseIterable, Sendable {
    case everyone
    case following
    case mentioned
    case verified
}

/// Post media type. Mirrors `posts.media_type`.
enum PostMediaType: String, Codable, Sendable {
    case image
    case video
}

/// Job work mode. Raw values are the wire format — display copy lives in
/// `displayName` (web/Android render "On-site", not "Onsite").
enum JobMode: String, Codable, CaseIterable, Sendable {
    case remote
    case hybrid
    case onsite

    /// Web parity: "Remote" / "Hybrid" / "On-site".
    var displayName: String {
        switch self {
        case .remote: return "Remote"
        case .hybrid: return "Hybrid"
        case .onsite: return "On-site"
        }
    }
}

/// Job employment type.
enum JobType: String, Codable, CaseIterable, Sendable {
    case fullTime = "full_time"
    case partTime = "part_time"
    case contract
    case internship

    var displayName: String {
        switch self {
        case .fullTime: return "Full-time"
        case .partTime: return "Part-time"
        case .contract: return "Contract"
        case .internship: return "Internship"
        }
    }

    /// Order for chips/pickers — matches the web ordering (Full-time, Part-time,
    /// Internship, Contract) rather than the declaration order of `allCases`.
    static let displayOrder: [JobType] = [.fullTime, .partTime, .internship, .contract]
}

/// Notification kind. Backend writes one row per event in `notifications.type`.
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
    case toolLike = "tool_like"
    /// Any backend type the app doesn't model yet (e.g. `tool_version`). Decoding
    /// an unknown value falls back here instead of throwing — one unmodeled row
    /// must not break the whole notifications list.
    case unknown

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = NotificationType(rawValue: raw) ?? .unknown
    }
}

/// Club member role.
enum ClubRole: String, Codable, Sendable {
    case member
    case admin
    case owner
}

/// Club member status (private clubs use 'pending' before admin approval;
/// 'declined' marks a denied join request — the user may re-request later).
enum ClubMemberStatus: String, Codable, Sendable {
    case active
    case pending
    case banned
    case declined
}

/// Job application status.
enum JobApplicationStatus: String, Codable, Sendable {
    case pending
    case shortlisted
    case rejected
    case accepted
}

/// Ad campaign type / placement.
enum AdCampaignType: String, Codable, CaseIterable, Sendable {
    case socialFeed = "social_feed"
    case webNetwork = "web_network"
    case videos
    case clubs
    case financeOffice = "finance_office"
    case profile
}

/// Ad campaign goal (CTA).
enum AdGoal: String, Codable, CaseIterable, Sendable {
    case profileVisit = "profile_visit"
    case websiteVisit = "website_visit"
    case message
}

/// Ad campaign status.
enum AdStatus: String, Codable, CaseIterable, Sendable {
    case active
    case paused
    case draft
}

/// Job credit kind for `POST /me/job-credits/buy`.
enum JobCreditKind: String, Codable, Sendable {
    case hotJob = "hot_job"
    case hotApp = "hot_app"
}

/// Support ticket type.
enum SupportTicketType: String, Codable, CaseIterable, Sendable {
    case general
    case bug
    case account
    case billing
    case business
    case support
}
