import Foundation

enum UserType: String, Codable, CaseIterable, Sendable {
    case individual
    case company
    case club
}

enum SubscriptionTier: String, Codable, CaseIterable, Sendable {
    case free
    case portfolio
    case bureaucrat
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
    case toolLike = "tool_like"
    case unknown

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = NotificationType(rawValue: raw) ?? .unknown
    }
}

enum ClubRole: String, Codable, Sendable {
    case member
    case admin
    case owner
}

enum ClubMemberStatus: String, Codable, Sendable {
    case active
    case pending
    case banned
    case declined
}

enum AdCampaignType: String, Codable, CaseIterable, Sendable {
    case socialFeed = "social_feed"
    case webNetwork = "web_network"
    case videos
    case clubs
    case financeOffice = "finance_office"
    case profile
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
