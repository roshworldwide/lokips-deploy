package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** User type. Mirrors backend `users.type`. */
@Serializable
enum class UserType {
    @SerialName("individual") INDIVIDUAL,
    @SerialName("company") COMPANY,
    @SerialName("club") CLUB,
}

/** Premium subscription tier. Mirrors `users.subscription_tier`. */
@Serializable
enum class SubscriptionTier {
    @SerialName("free") FREE,
    @SerialName("portfolio") PORTFOLIO,
    @SerialName("bureaucrat") BUREAUCRAT,
}

/** Reply permission on a post. Mirrors `posts.reply_permission`. */
@Serializable
enum class ReplyPermission {
    @SerialName("everyone") EVERYONE,
    @SerialName("following") FOLLOWING,
    @SerialName("mentioned") MENTIONED,
    @SerialName("verified") VERIFIED,
}

/** Post media type. Mirrors `posts.media_type`. */
@Serializable
enum class PostMediaType {
    @SerialName("image") IMAGE,
    @SerialName("video") VIDEO,
}

/** Job work mode. */
@Serializable
enum class JobMode {
    @SerialName("remote") REMOTE,
    @SerialName("hybrid") HYBRID,
    @SerialName("onsite") ONSITE,
}

/** Job employment type. */
@Serializable
enum class JobType {
    @SerialName("full_time") FULL_TIME,
    @SerialName("part_time") PART_TIME,
    @SerialName("contract") CONTRACT,
    @SerialName("internship") INTERNSHIP,
}

/**
 * Notification kind. Backend writes one row per event in `notifications.type`.
 *
 * [UNKNOWN] catches any backend type the app doesn't model yet (e.g. `tool_version`).
 * The app's Json is configured with `coerceInputValues = true`, so any field of
 * type [NotificationType] must default to [UNKNOWN] — that makes unknown server
 * values fall back here instead of throwing.
 */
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

/** Club member role. */
@Serializable
enum class ClubRole {
    @SerialName("member") MEMBER,
    @SerialName("admin") ADMIN,
    @SerialName("owner") OWNER,
}

/**
 * Club member status. Approval clubs use 'pending' before an admin decision;
 * a denied request becomes 'declined' (the user may re-request, which moves it
 * back to 'pending').
 */
@Serializable
enum class ClubMemberStatus {
    @SerialName("active") ACTIVE,
    @SerialName("pending") PENDING,
    @SerialName("declined") DECLINED,
    @SerialName("banned") BANNED,
}

/** Job application status. */
@Serializable
enum class JobApplicationStatus {
    @SerialName("pending") PENDING,
    @SerialName("shortlisted") SHORTLISTED,
    @SerialName("rejected") REJECTED,
    @SerialName("accepted") ACCEPTED,
}

/** Ad campaign type / placement. */
@Serializable
enum class AdCampaignType {
    @SerialName("social_feed") SOCIAL_FEED,
    @SerialName("web_network") WEB_NETWORK,
    @SerialName("videos") VIDEOS,
    @SerialName("clubs") CLUBS,
    @SerialName("finance_office") FINANCE_OFFICE,
    @SerialName("profile") PROFILE,
}

/** Ad campaign goal (CTA). */
@Serializable
enum class AdGoal {
    @SerialName("profile_visit") PROFILE_VISIT,
    @SerialName("website_visit") WEBSITE_VISIT,
    @SerialName("message") MESSAGE,
}

/** Ad campaign status. */
@Serializable
enum class AdStatus {
    @SerialName("active") ACTIVE,
    @SerialName("paused") PAUSED,
    @SerialName("draft") DRAFT,
}

/** Job credit kind for `POST /me/job-credits/buy`. */
@Serializable
enum class JobCreditKind {
    @SerialName("hot_job") HOT_JOB,
    @SerialName("hot_app") HOT_APP,
}

/** Support ticket type. */
@Serializable
enum class SupportTicketType {
    @SerialName("general") GENERAL,
    @SerialName("bug") BUG,
    @SerialName("account") ACCOUNT,
    @SerialName("billing") BILLING,
    @SerialName("business") BUSINESS,
    @SerialName("support") SUPPORT,
}
