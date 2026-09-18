package com.lokips.android.data.repository

import com.lokips.android.core.network.Page
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreatePostPayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ShareBody
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PostRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    enum class FeedKind { FOR_YOU, FOLLOWING, TRENDING }

    suspend fun feed(kind: FeedKind, cursor: String?, limit: Int = 20, contentType: String? = null): Page<Post> =
        apiCall(json) {
            val env = when (kind) {
                FeedKind.FOR_YOU -> api.feedForYou(limit, cursor, contentType)
                FeedKind.FOLLOWING -> api.feedFollowing(limit, cursor, contentType)
                FeedKind.TRENDING -> api.feedTrending(limit, cursor)
            }
            Page(env.posts, env.nextCursor)
        }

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

    suspend fun repostsByUser(userId: String, limit: Int = 50): List<Post> =
        apiCall(json) { api.repostsByUser(userId, limit).posts }

    suspend fun postsByHashtag(tag: String, limit: Int = 20): List<Post> =
        apiCall(json) { api.postsByHashtag(tag, limit).posts }

    suspend fun savedPosts(cursor: String?, limit: Int = 20): Page<Post> =
        apiCall(json) {
            val env = api.savedPosts(limit, cursor)
            Page(env.posts, env.nextCursor)
        }

    suspend fun fetch(id: String): Post =
        apiCall(json) { api.fetchPost(id).post }

    suspend fun postThread(postId: String): List<Post> =
        apiCall(json) { api.postThread(postId).posts }

    suspend fun create(payload: CreatePostPayload): Post =
        apiCall(json) { api.createPost(payload).post }

    suspend fun update(id: String, payload: UpdatePostPayload): Post =
        apiCall(json) { api.updatePost(id, payload).post }

    suspend fun delete(id: String) {
        apiCall(json) { api.deletePost(id) }
    }

    suspend fun pin(id: String): String? =
        apiCall(json) { api.pinPost(id).pinnedPostId }

    suspend fun unpin(id: String): String? =
        apiCall(json) { api.unpinPost(id).pinnedPostId }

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

    suspend fun logImpression(id: String) {
        runCatching { apiCall(json) { api.logImpression(id) } }
    }
}
