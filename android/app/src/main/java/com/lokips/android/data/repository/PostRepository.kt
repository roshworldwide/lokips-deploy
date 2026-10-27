package com.lokips.android.data.repository

import com.lokips.android.core.common.MutedWords
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.Page
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreatePostPayload
import com.lokips.android.data.model.PollVotePayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostPoll
import com.lokips.android.data.model.ShareBody
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.coroutines.CancellationException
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
    private val mutedWords: MutedWords,
) {
    /** Which feed to load. Mirrors iOS `PostService.FeedKind` + its path mapping. */
    enum class FeedKind { FOR_YOU, FOLLOWING, TRENDING }

    /**
     * The server-built feed. Null [contentType] = the social feed: ONE feed of
     * at most 20 posts the viewer hasn't seen (followed → trending topics →
     * everyone else) with a null cursor — refresh for a new one. "video" = the
     * Videos screen: video posts only, unviewed first with authors scattered,
     * paged by cursor. TRENDING has no contentType filter server-side.
     *
     * `GET /feed` carries the viewer's muted words, so the server leaves those
     * posts out. Hidden only on the device, they were never seen, so the
     * server kept serving them as unseen, the feed came up short and it never
     * fell back to older posts. The feed screen still filters them as well.
     * A server without the parameter answers 400 (its query schema is
     * strict), so the feed is then asked for once more without it and
     * filtered only on the device, as before; iOS and web do the same.
     */
    suspend fun feed(kind: FeedKind, cursor: String?, limit: Int = 20, contentType: String? = null): Page<Post> {
        val muted = if (kind == FeedKind.FOR_YOU) mutedWords.feedQuery() else null
        if (muted != null) {
            try {
                return feedPage(kind, cursor, limit, contentType, muted)
            } catch (e: ApiError) {
                if (!e.isBadRequest) throw e
            }
        }
        return feedPage(kind, cursor, limit, contentType, muted = null)
    }

    private suspend fun feedPage(
        kind: FeedKind,
        cursor: String?,
        limit: Int,
        contentType: String?,
        muted: String?,
    ): Page<Post> =
        apiCall(json) {
            val env = when (kind) {
                FeedKind.FOR_YOU -> api.feedForYou(limit, cursor, contentType, muted)
                FeedKind.FOLLOWING -> api.feedFollowing(limit, cursor, contentType)
                FeedKind.TRENDING -> api.feedTrending(limit, cursor)
            }
            Page(env.posts, env.nextCursor)
        }

    /** A 400: Zod's field errors, or a plain "Bad request" such as an unknown key. */
    private val ApiError.isBadRequest: Boolean
        get() = this is ApiError.Validation || (this is ApiError.Server && statusCode == 400)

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

    suspend fun create(payload: CreatePostPayload): Post =
        apiCall(json) { api.createPost(payload).post }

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
     * Impression tracking — errors never surface to the UI (the server is
     * dupe-resilient). Returns whether the server recorded it, so the caller
     * can report the post again later; mirrors iOS `logImpression`.
     */
    suspend fun logImpression(id: String): Boolean =
        try {
            apiCall(json) { api.logImpression(id) }.isSuccessful
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }
}
