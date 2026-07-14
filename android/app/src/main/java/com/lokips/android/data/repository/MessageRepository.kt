package com.lokips.android.data.repository

import com.lokips.android.core.network.Page
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.FindOrCreateConversationBody
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/conversations*` — port of iOS `MessageService`. */
@Singleton
class MessageRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** The inbox list. */
    suspend fun conversations(): List<Conversation> =
        apiCall(json) { api.conversations().conversations }

    /** Returns the conversation id (existing or new); 200 vs 201 is opaque here. */
    suspend fun findOrCreate(targetUserId: String): String =
        apiCall(json) {
            api.findOrCreateConversation(FindOrCreateConversationBody(targetUserId)).conversationId
        }

    /** Paginated thread; the backend returns each page oldest-first. */
    suspend fun messages(conversationId: String, cursor: String?, limit: Int = 50): Page<Message> =
        apiCall(json) {
            val env = api.messages(conversationId, limit, cursor)
            Page(env.messages, env.nextCursor)
        }

    suspend fun send(conversationId: String, payload: SendMessagePayload): Message =
        apiCall(json) { api.sendMessage(conversationId, payload).message }

    /** Zeros the viewer's unread count + stamps read_at on the thread. */
    suspend fun markRead(conversationId: String) {
        apiCall(json) { api.markConversationRead(conversationId) }
    }
}
