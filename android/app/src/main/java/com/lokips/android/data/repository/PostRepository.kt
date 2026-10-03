package com.lokips.android.data.repository

import com.lokips.android.core.network.Page
import com.lokips.android.core.common.MediaMetaCache
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreatePostPayload
import com.lokips.android.data.model.NewPostsResponse
import com.lokips.android.data.model.PollVotePayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostPoll
import com.lokips.android.data.model.ShareBody
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * `/feed*` + `/posts*` — port of iOS `PostService`. Returns plain decoded data;
 * feed/list endpoints are adapted to [Page]. State/caching lives a layer up.
 */
@Singleton
class PostRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Which feed to load. Mirrors iOS `PostService.FeedKind` + its path mapping. */
    enum class FeedKind { FOR_YOU, FOLLOWING, TRENDING }

    /**
     * The personalized feed (followed → interest-matched → recent, ranked
     * server-side). [contentType] = "video" restricts it to video posts in the
     * same priority order (the Clips screen); null = the mixed social feed.
     * TRENDING has no contentType filter server-side. [since] (FOR_YOU only) is
     * a previous batch's `servedAt`: the posts that went live after it come
     * first. The page carries the new batch's own `servedAt`.
     */
    suspend fun feed(
        kind: FeedKind,
        cursor: String?,
        limit: Int = 20,
        contentType: String? = null,
        since: Long? = null,
    ): Page<Post> =
        apiCall(json) {
            val env = when (kind) {
                FeedKind.FOR_YOU -> api.feedForYou(limit, cursor, contentType, since)
                FeedKind.FOLLOWING -> api.feedFollowing(limit, cursor, contentType)
                FeedKind.TRENDING -> api.feedTrending(limit, cursor)
            }
            Page(env.posts, env.nextCursor, env.servedAt)
        }

    /** The "N new posts" pill: unseen posts that went live after [since] (the batch's `servedAt`). */
    suspend fun newPostsSince(since: Long): NewPostsResponse =
        apiCall(json) { api.feedNewPosts(since) }

    /** Editorial/news posts (`GET posts/news`) — same [Post] shape + cursor as the feed. */
    suspend fun newsPosts(cursor: String?, limit: Int = 20): Page<Post> =
        apiCall(json) {
            val env = api.newsPosts(limit, cursor)
            Page(env.posts, env.nextCursor)
        }

    suspend fun postsByUser(userId: String, cursor: String?, limit: Int = 20): Page<Post> =
        apiCall(json) {
            val env = api.postsByUser(userId, limit, cursor)
            Page(env.posts, env.nextCursor)
        }

    /** Posts the user has reposted (no cursor in v1). */
    suspend fun repostsByUser(userId: String, limit: Int = 50): List<Post> =
        apiCall(json) { api.repostsByUser(userId, limit).posts }

    suspend fun postsByHashtag(tag: String, limit: Int = 20): List<Post> =
        apiCall(json) { api.postsByHashtag(tag, limit).posts }

    suspend fun savedPosts(cursor: String?, limit: Int = 20): Page<Post> =
        apiCall(json) {
            val env = api.savedPosts(limit, cursor)
            Page(env.posts, env.nextCursor)
        }

    /** The signed-in user's own queued posts (not yet published). */
    suspend fun scheduledPosts(cursor: String?, limit: Int = 20): Page<Post> =
        apiCall(json) {
            val env = api.scheduledPosts(limit, cursor)
            Page(env.posts, env.nextCursor)
        }

    suspend fun fetch(id: String): Post =
        apiCall(json) { api.fetchPost(id).post }

    /**
     * Every post in [id]'s thread, head first. Empty for a standalone post —
     * one call instead of walking `threadId` a post at a time.
     */
    suspend fun thread(id: String): List<Post> =
        apiCall(json) { api.fetchThread(id).posts }

    /**
     * Cast or change this account's poll vote. Returns the fresh tally, so the
     * caller swaps the buttons for results without a refetch.
     */
    suspend fun votePoll(id: String, optionIndex: Int): PostPoll =
        apiCall(json) { api.votePoll(id, PollVotePayload(optionIndex)).poll }

    suspend fun create(payload: CreatePostPayload): Post {
        // Media spec §2. Attached here rather than in each composer: the
        // dimensions are already keyed by the URL the upload returned, so this
        // is the one place that sees the final `media` list and can align them
        // index-for-index. Left alone if the caller already set it, and omitted
        // entirely when nothing was measured.
        val withMeta =
            if (payload.mediaMeta == null && !payload.media.isNullOrEmpty()) {
                payload.copy(mediaMeta = MediaMetaCache.metaFor(payload.media))
            } else {
                payload
            }
        return apiCall(json) { api.createPost(withMeta).post }
    }

    suspend fun update(id: String, payload: UpdatePostPayload): Post =
        apiCall(json) { api.updatePost(id, payload).post }

    suspend fun delete(id: String) {
        apiCall(json) { api.deletePost(id) }
    }

    /** Pin [id] to my profile (one at a time; replaces any previous pin). */
    suspend fun pin(id: String): String? =
        apiCall(json) { api.pinPost(id).pinnedPostId }

    suspend fun unpin(id: String): String? =
        apiCall(json) { api.unpinPost(id).pinnedPostId }

    /** Report a post to the Lokips moderation team. */
    suspend fun report(id: String, reason: String) {
        apiCall(json) { api.reportPost(id, com.lokips.android.data.model.ReportBody(reason)) }
    }

    suspend fun like(id: String) {
        apiCall(json) { api.likePost(id) }
    }

    suspend fun unlike(id: String) {
        apiCall(json) { api.unlikePost(id) }
    }

    suspend fun save(id: String) {
        apiCall(json) { api.savePost(id) }
    }

    suspend fun unsave(id: String) {
        apiCall(json) { api.unsavePost(id) }
    }

    suspend fun repost(id: String) {
        apiCall(json) { api.repost(id) }
    }

    suspend fun unrepost(id: String) {
        apiCall(json) { api.unrepost(id) }
    }

    suspend fun share(id: String, channel: String? = null) {
        apiCall(json) { api.sharePost(id, ShareBody(channel)) }
    }

    /**
     * Fire-and-forget impression tracking — errors are swallowed (analytics
     * shouldn't surface to the UI; the server is dupe-resilient). Mirrors the
     * iOS `logImpression` that catches and ignores.
     */
    suspend fun logImpression(id: String) {
        runCatching { apiCall(json) { api.logImpression(id) } }
    }
}
