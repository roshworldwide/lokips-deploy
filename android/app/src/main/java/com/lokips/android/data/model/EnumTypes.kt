package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class UserType {
    @SerialName("individual") INDIVIDUAL,
    @SerialName("company") COMPANY,
    @SerialName("club") CLUB,
}

@Serializable
enum class SubscriptionTier {
    @SerialName("free") FREE,
    @SerialName("portfolio") PORTFOLIO,
    @SerialName("bureaucrat") BUREAUCRAT,
}

@Serializable
enum class ReplyPermission {
    @SerialName("everyone") EVERYONE,
    @SerialName("following") FOLLOWING,
    @SerialName("mentioned") MENTIONED,
    @SerialName("verified") VERIFIED,
}

@Serializable
enum class PostMediaType {
    @SerialName("image") IMAGE,
    @SerialName("video") VIDEO,
}

@Serializable
enum class NotificationType {
    @SerialName("follow") FOLLOW,
    @SerialName("follow_request") FOLLOW_REQUEST,
    @SerialName("follow_accepted") FOLLOW_ACCEPTED,
    @SerialName("like") LIKE,
    @SerialName("repost") REPOST,
    @SerialName("reply") REPLY,
    @SerialName("message") MESSAGE,
    @SerialName("collaboration_request") COLLABORATION_REQUEST,
    @SerialName("collaboration_accepted") COLLABORATION_ACCEPTED,
    @SerialName("tool_like") TOOL_LIKE,
    @SerialName("unknown") UNKNOWN,
}

@Serializable
enum class ClubRole {
    @SerialName("member") MEMBER,
    @SerialName("admin") ADMIN,
    @SerialName("owner") OWNER,
}

@Serializable
enum class ClubMemberStatus {
    @SerialName("active") ACTIVE,
    @SerialName("pending") PENDING,
    @SerialName("declined") DECLINED,
    @SerialName("banned") BANNED,
}

@Serializable
enum class AdCampaignType {
    @SerialName("social_feed") SOCIAL_FEED,
    @SerialName("web_network") WEB_NETWORK,
    @SerialName("videos") VIDEOS,
    @SerialName("clubs") CLUBS,
    @SerialName("finance_office") FINANCE_OFFICE,
    @SerialName("profile") PROFILE,
}

@Serializable
enum class AdGoal {
    @SerialName("profile_visit") PROFILE_VISIT,
    @SerialName("website_visit") WEBSITE_VISIT,
    @SerialName("message") MESSAGE,
}

@Serializable
enum class AdStatus {
    @SerialName("active") ACTIVE,
    @SerialName("paused") PAUSED,
    @SerialName("draft") DRAFT,
}

@Serializable
enum class SupportTicketType {
    @SerialName("general") GENERAL,
    @SerialName("bug") BUG,
    @SerialName("account") ACCOUNT,
    @SerialName("billing") BILLING,
    @SerialName("business") BUSINESS,
    @SerialName("support") SUPPORT,
}
