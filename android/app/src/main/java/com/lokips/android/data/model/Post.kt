package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the backend `publicPost(...)` serializer in
 * `backend/src/lib/serializers.ts`. Includes counts and viewer state.
 *
 * Note: `media` is a `List<String>` of URLs in current backend behavior (the
 * serializer JSON.parses `media_json`). If a future post stores media as
 * objects, decode into a richer type. For v1 a string array is sufficient.
 */
@Serializable
data class Post(
    val id: String,
    val userId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String? = null,
    val authorOpenToWork: Boolean = false,
    val authorIsHiring: Boolean = false,
    /** Author's paid tier — drives the crown badge in author rows (backend `authorSubscriptionTier`). */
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

    /**
     * ISO8601 (`timestamp`) and Unix-ms (`createdAt`). Backend sends both;
     * we keep both for display vs math.
     */
    val timestamp: String,
    val createdAt: Long,

    val likes: Int,
    val reposts: Int,
    /** Reply count from backend's COUNT(*) on replies. Wire name stays `comments`;
     *  the UI label is "Replies". */
    val comments: Int,
    val shares: Int,
    val impressions: Int,

    val isLiked: Boolean = false,
    val isReposted: Boolean = false,
    val isSaved: Boolean = false,

    /** Epoch-millis UTC publish time for a queued post; null once live. */
    val scheduledAt: Long? = null,
    /** True while the post is queued (hidden from feeds until due). */
    val isScheduled: Boolean = false,
) {
    /** Best display URL for the post's hero media (first item), or null. */
    val heroMediaUrl: String?
        get() = media.firstOrNull()

    /**
     * Returns a copy with one engagement count adjusted by [delta]. Used
     * for optimistic updates without mutating the cached store value
     * in-place.
     */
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

// MARK: - List envelopes

@Serializable
data class PostListEnvelope(
    val posts: List<Post>,
    val nextCursor: String? = null,
)

@Serializable
data class PostEnvelope(
    val post: Post,
)

// MARK: - Create / update payloads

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
    /** Epoch-millis UTC — queue the post instead of publishing immediately. */
    val scheduledAt: Long? = null,
)

@Serializable
data class UpdatePostPayload(
    val content: String? = null,
    val media: List<String>? = null,
    val replyPermission: ReplyPermission? = null,
)
