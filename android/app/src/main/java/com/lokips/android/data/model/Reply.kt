package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the reply object returned by `GET /posts/:id/replies` and
 * `POST /posts/:id/replies` in the backend.
 */
@Serializable
data class Reply(
    val id: String,
    val postId: String,
    val parentReplyId: String? = null,
    val userId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String? = null,
    /** Author's verified seal (backend `authorIsVerified`). */
    val authorIsVerified: Boolean = false,
    /** Author's plan badge (backend `authorPlan`, added 1 Nov 2026). Missing, null or unknown decodes to FREE. */
    val authorPlan: SubscriptionTier = SubscriptionTier.FREE,

    val content: String,
    val mentionedUsers: List<String>,

    val isHidden: Boolean = false,
    val hiddenBy: String? = null,

    val timestamp: String,   // ISO8601
    val createdAt: Long,     // Unix ms

    val likes: Int,
    val reposts: Int,
    /** DIRECT children only — X.com model: a reply is a full post of its own. */
    val repliesCount: Int = 0,
    val saves: Int = 0,
    val isLiked: Boolean = false,
    val isReposted: Boolean = false,
    val isSaved: Boolean = false,
)

@Serializable
data class ReplyListEnvelope(
    val replies: List<Reply>,
    val nextCursor: String? = null,
)

@Serializable
data class ReplyEnvelope(
    val reply: Reply,
)

@Serializable
data class CreateReplyPayload(
    val content: String,
    val parentReplyId: String? = null,
    val mentionedUsers: List<String>? = null,
)
