package com.lokips.android.data.model

import kotlinx.serialization.Serializable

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

    val timestamp: String,
    val createdAt: Long,

    val likes: Int,
    val reposts: Int,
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
