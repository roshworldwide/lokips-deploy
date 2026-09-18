package com.lokips.android.data.repository

import com.lokips.android.core.network.Page
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.Reply
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ReplyRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun replies(postId: String, cursor: String?, limit: Int = 50, parent: String? = null): Page<Reply> =
        apiCall(json) {
            val env = api.replies(postId, limit, cursor, parent)
            Page(env.replies, env.nextCursor)
        }

    suspend fun fetch(replyId: String): Reply =
        apiCall(json) { api.fetchReply(replyId).reply }

    suspend fun create(postId: String, payload: CreateReplyPayload): Reply =
        apiCall(json) { api.createReply(postId, payload).reply }

    suspend fun toggleLike(replyId: String): Boolean =
        apiCall(json) { api.toggleReplyLike(replyId).isLiked }

    suspend fun toggleRepost(replyId: String): Boolean =
        apiCall(json) { api.toggleReplyRepost(replyId).isReposted }

    suspend fun toggleSave(replyId: String): Boolean =
        apiCall(json) { api.toggleReplySave(replyId).isSaved }

    suspend fun hide(replyId: String) {
        apiCall(json) { api.hideReply(replyId) }
    }

    suspend fun delete(replyId: String) {
        apiCall(json) { api.deleteReply(replyId) }
    }
}
