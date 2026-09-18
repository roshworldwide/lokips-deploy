package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class Post(
    val id: String,
    val userId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String? = null,
    val authorSubscriptionTier: SubscriptionTier = SubscriptionTier.FREE,

    val content: String,
    val media: List<String>,
    val mediaType: PostMediaType? = null,
    val hashtags: List<String>,

    val clubId: String? = null,
    val threadId: String? = null,
    val parentId: String? = null,
    val isThreadHead: Boolean = false,

    val replySettings: ReplySettings,

    val timestamp: String,
    val createdAt: Long,

    val likes: Int,
    val reposts: Int,
    val comments: Int,
    val shares: Int,
    val impressions: Int,

    val isLiked: Boolean = false,
    val isReposted: Boolean = false,
    val isSaved: Boolean = false,

    val scheduledAt: Long? = null,
    val isScheduled: Boolean = false,
) {
    val heroMediaUrl: String?
        get() = media.firstOrNull()

    fun adjustingLikes(delta: Int): Post =
        copy(likes = maxOf(0, likes + delta), isLiked = delta > 0)

    fun adjustingReposts(delta: Int): Post =
        copy(reposts = maxOf(0, reposts + delta), isReposted = delta > 0)

    fun togglingSaved(): Post =
        copy(isSaved = !isSaved)
}

@Serializable
data class ReplySettings(
    val permission: ReplyPermission,
    val canChange: Boolean,
)

@Serializable
data class PostListEnvelope(
    val posts: List<Post>,
    val nextCursor: String? = null,
)

@Serializable
data class PostEnvelope(
    val post: Post,
)

@Serializable
data class CreatePostPayload(
    val content: String,
    val media: List<String>? = null,
    val mediaType: PostMediaType? = null,
    val clubId: String? = null,
    val threadId: String? = null,
    val parentId: String? = null,
    val isThreadHead: Boolean? = null,
    val replyPermission: ReplyPermission? = null,
    val scheduledAt: Long? = null,
)

@Serializable
data class UpdatePostPayload(
    val content: String? = null,
    val media: List<String>? = null,
    val replyPermission: ReplyPermission? = null,
)
