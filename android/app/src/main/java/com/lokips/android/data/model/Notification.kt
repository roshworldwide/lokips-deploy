package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the backend `notifications` row decorated by GET /notifications.
 * `payload` is a union of fields across all notification types — modeled
 * as a single optional-rich struct rather than a sealed hierarchy because
 * the JSON shape is flat and the type dispatching happens in the `type`
 * field ([NotificationType] from EnumTypes).
 *
 * `type` defaults to [NotificationType.UNKNOWN] so that — combined with the
 * app's `coerceInputValues = true` Json — an unmodeled server value coerces
 * here instead of throwing and breaking the whole notifications list.
 */
@Serializable
data class LokipsNotification(
    val id: String,
    val type: NotificationType = NotificationType.UNKNOWN,
    val actorId: String? = null,
    val postId: String? = null,
    val toolId: String? = null,
    val clubId: String? = null,
    val conversationId: String? = null,
    val payload: Payload? = null,
    val isRead: Boolean = false,
    val createdAt: Long,
) {
    @Serializable
    data class Payload(
        val userName: String? = null,
        val userHandle: String? = null,
        val userAvatar: String? = null,
        /** The actor's badges, drawn inline after their name (absent on older servers). */
        val userIsVerified: Boolean = false,
        val userPlan: SubscriptionTier = SubscriptionTier.FREE,
        val postPreview: String? = null,
        /** The post's first photo, on post rows — the list's thumbnail. */
        val postImage: String? = null,
        val messagePreview: String? = null,
        /** The reply's own text, on `reply` rows. */
        val commentText: String? = null,
        val toolName: String? = null,
        val message: String? = null,
        val requestId: String? = null,
    )

    /** Who acted. The server fills these from the live account (GET /notifications). */
    val actorName: String
        get() = payload?.userName?.takeIf { it.isNotBlank() } ?: payload?.userHandle ?: "Someone"

    /**
     * Short human-readable summary line ("alice liked your post").
     * Used in the list row and in push banner copy.
     */
    val summary: String
        get() {
            val actor = actorName
            val tool = payload?.toolName
            return when (type) {
                NotificationType.FOLLOW -> "$actor followed you"
                NotificationType.FOLLOW_REQUEST -> "$actor requested to follow you"
                NotificationType.FOLLOW_ACCEPTED -> "$actor accepted your follow request"
                NotificationType.LIKE -> "$actor liked your post"
                NotificationType.REPOST -> "$actor reposted your post"
                NotificationType.REPLY -> "$actor replied to your post"
                NotificationType.MESSAGE -> "$actor sent you a message"
                NotificationType.COLLABORATION_REQUEST -> "$actor wants to collaborate on ${tool ?: "your tool"}"
                NotificationType.COLLABORATION_ACCEPTED -> "$actor accepted your collaboration request on ${tool ?: "a tool"}"
                NotificationType.COLLABORATION_INVITE -> "$actor invited you to collaborate on ${tool ?: "a tool"}"
                NotificationType.TOOL_LIKE -> "$actor liked your tool"
                NotificationType.TOOL_VERSION -> "$actor shipped a new version of ${tool ?: "a tool you follow"}"
                NotificationType.TOOL_VERSION_APPROVED -> "Your update to ${tool ?: "your tool"} was approved"
                NotificationType.TOOL_VERSION_REJECTED -> "Your update to ${tool ?: "your tool"} needs changes"
                NotificationType.RESUME_PARSE_FAILED -> "We couldn't read your resume — try uploading it again"
                NotificationType.SUBSCRIPTION_CANCELLED -> "Your subscription has been cancelled"
                NotificationType.DROP_MENTION -> "$actor mentioned you in their drop"
                // Push-only — filtered out of the list by persistsInApp; never shown.
                NotificationType.CAMPAIGN, NotificationType.POST_LOW_REACH,
                NotificationType.COLLAB_PENDING, NotificationType.VIDEO_FOLLOW_DISPATCHED,
                NotificationType.UNKNOWN -> payload?.message ?: "Lokips update"
            }
        }

    /** Optional preview snippet shown under the summary line. */
    val preview: String?
        get() = when (type) {
            NotificationType.LIKE,
            NotificationType.REPOST,
            NotificationType.TOOL_LIKE -> payload?.postPreview
            NotificationType.REPLY -> payload?.commentText ?: payload?.postPreview
            NotificationType.MESSAGE -> payload?.messagePreview
            NotificationType.COLLABORATION_REQUEST,
            NotificationType.COLLABORATION_INVITE -> payload?.message
            NotificationType.TOOL_VERSION,
            NotificationType.TOOL_VERSION_APPROVED,
            NotificationType.TOOL_VERSION_REJECTED -> payload?.toolName
            else -> null
        }

    /**
     * Icon key that matches the notification type. The value is the iOS SF
     * Symbol name for now — mapped to an Android icon at the UI layer.
     */
    val iconName: String
        get() = when (type) {
            NotificationType.FOLLOW,
            NotificationType.FOLLOW_ACCEPTED -> "person.fill.badge.plus"
            NotificationType.FOLLOW_REQUEST -> "person.fill.questionmark"
            NotificationType.LIKE,
            NotificationType.TOOL_LIKE -> "heart.fill"
            NotificationType.REPOST -> "arrow.2.squarepath"
            NotificationType.REPLY -> "bubble.left.fill"
            NotificationType.MESSAGE -> "envelope.fill"
            NotificationType.COLLABORATION_REQUEST,
            NotificationType.COLLABORATION_ACCEPTED,
            NotificationType.COLLABORATION_INVITE -> "person.2.fill"
            else -> "bell.fill"
        }
}

/** Backend list envelope. */
@Serializable
data class NotificationListEnvelope(
    val notifications: List<LokipsNotification>,
    val nextCursor: String? = null,
)

/** Filter chip values mirror the backend `filter` query param. */
enum class NotificationFilter {
    ALL,
    INTERACTIONS,   // like, repost, tool_like
    COMMENTS,       // reply
    FOLLOWS,        // follow, follow_request, follow_accepted
    MESSAGES;

    val label: String
        get() = when (this) {
            ALL -> "All"
            INTERACTIONS -> "Likes & Reposts"
            // Enum name + wire value stay `comments` (backend filter param);
            // the tab reads "Mentions" as on web/X — replies and @mentions.
            COMMENTS -> "Mentions"
            FOLLOWS -> "Followers"
            MESSAGES -> "Messages"
        }
}
