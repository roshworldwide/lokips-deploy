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

    /** Only sent (as true) when the author is a bot whose badge is switched on. */
    val authorIsBot: Boolean = false,
    val authorBotLabel: String? = null,
) {
    val authorBadgeLabel: String?
        get() = botBadgeLabel(authorIsBot, authorBotLabel)
}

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
