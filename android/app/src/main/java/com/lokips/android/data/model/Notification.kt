package com.lokips.android.data.model

import kotlinx.serialization.Serializable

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
        val postPreview: String? = null,
        val messagePreview: String? = null,
        val toolName: String? = null,
        val message: String? = null,
        val requestId: String? = null,
    )

    val summary: String
        get() {
            val actor = payload?.userName ?: "Someone"
            return when (type) {
                NotificationType.FOLLOW -> "$actor followed you"
                NotificationType.FOLLOW_REQUEST -> "$actor requested to follow you"
                NotificationType.FOLLOW_ACCEPTED -> "$actor accepted your follow request"
                NotificationType.LIKE -> "$actor liked your post"
                NotificationType.REPOST -> "$actor reposted your post"
                NotificationType.REPLY -> "$actor replied to your post"
                NotificationType.MESSAGE -> "$actor sent you a message"
                NotificationType.COLLABORATION_REQUEST -> {
                    val tool = payload?.toolName ?: "your tool"
                    "$actor wants to collaborate on $tool"
                }
                NotificationType.COLLABORATION_ACCEPTED -> {
                    val tool = payload?.toolName ?: "a tool"
                    "$actor accepted your collaboration request on $tool"
                }
                NotificationType.TOOL_LIKE -> "$actor liked your tool"
                NotificationType.UNKNOWN -> "You have a new notification"
            }
        }

    val preview: String?
        get() = when (type) {
            NotificationType.LIKE,
            NotificationType.REPOST,
            NotificationType.REPLY,
            NotificationType.TOOL_LIKE -> payload?.postPreview
            NotificationType.MESSAGE -> payload?.messagePreview
            NotificationType.COLLABORATION_REQUEST -> payload?.message
            NotificationType.FOLLOW,
            NotificationType.FOLLOW_REQUEST,
            NotificationType.FOLLOW_ACCEPTED,
            NotificationType.COLLABORATION_ACCEPTED,
            NotificationType.UNKNOWN -> null
        }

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
            NotificationType.COLLABORATION_REQUEST -> "person.2.fill"
            NotificationType.COLLABORATION_ACCEPTED -> "person.fill.checkmark"
            NotificationType.UNKNOWN -> "bell.fill"
        }
}

@Serializable
data class NotificationListEnvelope(
    val notifications: List<LokipsNotification>,
    val nextCursor: String? = null,
)

enum class NotificationFilter {
    ALL,
    INTERACTIONS,
    COMMENTS,
    FOLLOWS,
    MESSAGES;

    val label: String
        get() = when (this) {
            ALL -> "All"
            INTERACTIONS -> "Likes & Reposts"
            COMMENTS -> "Replies"
            FOLLOWS -> "Followers"
            MESSAGES -> "Messages"
        }
}
