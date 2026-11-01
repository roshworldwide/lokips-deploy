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
/**
 * The drop ring on a profile (item 3, A3). Not `@Serializable`: it is derived
 * from `User.dropsRing`, which stays a String so an unknown server value cannot
 * break a profile load.
 */
enum class DropRingState { NONE, UNSEEN, SEEN }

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

/**
 * Notification kind. Backend writes one row per event in `notifications.type`.
 *
 * Every type the backend writes is modelled (same set as iOS `NotificationType`).
 * [UNKNOWN] catches a type added server-side later; the app's Json is
 * configured with `coerceInputValues = true`, so any field of type
 * [NotificationType] must default to [UNKNOWN] — that makes unknown server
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
    @SerialName("collaboration_invite") COLLABORATION_INVITE,
    @SerialName("tool_like") TOOL_LIKE,
    @SerialName("tool_version") TOOL_VERSION,
    @SerialName("tool_version_approved") TOOL_VERSION_APPROVED,
    @SerialName("tool_version_rejected") TOOL_VERSION_REJECTED,
    @SerialName("resume_parse_failed") RESUME_PARSE_FAILED,
    @SerialName("subscription_cancelled") SUBSCRIPTION_CANCELLED,
    /** A Drops Mention sticker named you (payload.dropId). */
    @SerialName("drop_mention") DROP_MENTION,
    // Push-only nudges (lib/campaigns.ts, lib/notifCrons.ts) — see [persistsInApp].
    @SerialName("campaign") CAMPAIGN,
    @SerialName("post_low_reach") POST_LOW_REACH,
    @SerialName("collab_pending") COLLAB_PENDING,
    @SerialName("video_follow_dispatched") VIDEO_FOLLOW_DISPATCHED,
    @SerialName("unknown") UNKNOWN,
    ;

    /**
     * Does this belong in the in-app Notifications list? Something a person did
     * stays; campaign/cron nudges were already shown once as a push banner and
     * must not linger. [UNKNOWN] is hidden too — before this, every type the app
     * didn't model rendered as "You have a new notification" (iOS `persistsInApp`).
     */
    val persistsInApp: Boolean
        get() = this !in setOf(CAMPAIGN, POST_LOW_REACH, COLLAB_PENDING, VIDEO_FOLLOW_DISPATCHED, UNKNOWN)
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
