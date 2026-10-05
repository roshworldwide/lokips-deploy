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
    /** Author's paid tier — drives the crown badge in author rows (backend `authorSubscriptionTier`). */
    val authorSubscriptionTier: SubscriptionTier = SubscriptionTier.FREE,

    val content: String,
    val media: List<String>,
    val mediaType: PostMediaType? = null,
    /**
     * Migration 050 — parallel to [media], `{width, height, duration?}` per
     * item, entries null when unknown and the array possibly short. Decoded so
     * the Send screen can shape its preview before anything loads; every
     * reader must still fall back to measuring.
     */
    val mediaMeta: List<MediaDimensions?> = emptyList(),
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

    /** Null on posts that carry no poll (migration 033). */
    val poll: PostPoll? = null,
) {
    /** Best display URL for the post's hero media (first item), or null. */
    val heroMediaUrl: String?
        get() = media.firstOrNull()

    /**
     * Video by the shared rule ([MediaKind]): `mediaType` VIDEO, or no type and
     * a video file. A post from before `media_type` existed is still a clip.
     */
    val isVideo: Boolean
        get() = mediaType == PostMediaType.VIDEO ||
            (mediaType == null && com.lokips.android.core.common.MediaKind.looksLikeVideo(heroMediaUrl))

    /**
     * Identifies the thread this post belongs to; null for a standalone post.
     *
     * The head is created before its own thread id exists, so the backend may
     * leave `threadId` null on it and only stamp the continuations — the head
     * therefore keys off its own id.
     */
    val threadKey: String?
        get() = threadId ?: if (isThreadHead) id else null

    /**
     * True for the 2nd..Nth post of a thread. These continue the head rather
     * than standing alone, so a timeline lists the head only and the post page
     * unrolls the rest; listing them separately is what made one thread read as
     * several unrelated posts (client 2026-08-16, issue 4).
     */
    val isThreadContinuation: Boolean
        get() = threadId != null && !isThreadHead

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
    /**
     * Social feed only: when the server built this batch (epoch ms, the
     * server's clock). The "N new posts" check asks `GET /feed/new` for posts
     * that went live after it. Null from older servers and other lists.
     */
    val servedAt: Long? = null,
)

/**
 * `GET /feed/new?since=<servedAt>` — how many posts the viewer hasn't seen went
 * live after their feed was served (their own excluded), with up to three of
 * the authors for the "N new posts" pill.
 */
@Serializable
data class NewPostsResponse(
    val count: Int = 0,
    val authors: List<NewPostAuthor> = emptyList(),
)

@Serializable
data class NewPostAuthor(
    val id: String,
    val name: String = "",
    val username: String = "",
    val avatar: String? = null,
)

@Serializable
data class PostEnvelope(
    val post: Post,
)

// MARK: - Create / update payloads

/**
 * A poll as the clients render it: option labels with a parallel tally, plus
 * the viewer's own choice so results can replace the buttons once they vote.
 * [votes] is index-aligned with [options].
 */
@Serializable
data class PostPoll(
    val options: List<String>,
    val votes: List<Int>,
    val totalVotes: Int,
    /** The viewer's option index, or null if they haven't voted. */
    val myVote: Int? = null,
) {
    val hasVoted: Boolean get() = myVote != null

    /** Whole-percent share of [totalVotes] for [index]; 0 when nobody's voted. */
    fun percentAt(index: Int): Int {
        if (totalVotes <= 0) return 0
        return ((votes.getOrElse(index) { 0 } * 100f) / totalVotes).toInt()
    }
}

@Serializable
data class PollVotePayload(val optionIndex: Int)

@Serializable
data class PollVoteEnvelope(val poll: PostPoll)

@Serializable
data class CreatePostPayload(
    val content: String,
    val media: List<String>? = null,
    /**
     * Media spec §2 — parallel to [media], one entry per item, null where the
     * size is unknown. Populated from `MediaMetaCache` just before sending;
     * omitted entirely when nothing was measured, so an unmeasured post encodes
     * exactly the payload it did before this existed.
     */
    val mediaMeta: List<MediaMeta?>? = null,
    val mediaType: PostMediaType? = null,
    val clubId: String? = null,
    val threadId: String? = null,
    val parentId: String? = null,
    val isThreadHead: Boolean? = null,
    val replyPermission: ReplyPermission? = null,
    /** Epoch-millis UTC — queue the post instead of publishing immediately. */
    val scheduledAt: Long? = null,
    /** 2–4 option labels. Omit for a post without a poll. */
    val poll: List<String>? = null,
)

@Serializable
data class UpdatePostPayload(
    val content: String? = null,
    val media: List<String>? = null,
    val replyPermission: ReplyPermission? = null,
)
