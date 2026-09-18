package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.DeleteMessageBody
import com.lokips.android.data.model.FindOrCreateConversationBody
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.MessageThreadPage
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class MessageRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun conversations(): List<Conversation> =
        apiCall(json) { api.conversations().conversations }

    suspend fun findOrCreate(targetUserId: String): String =
        apiCall(json) {
            api.findOrCreateConversation(FindOrCreateConversationBody(targetUserId)).conversationId
        }

    suspend fun messages(conversationId: String, cursor: String?, limit: Int = 50): MessageThreadPage =
        apiCall(json) {
            val env = api.messages(conversationId, limit, cursor)
            MessageThreadPage(env.messages, env.nextCursor, env.participants)
        }

    suspend fun send(conversationId: String, payload: SendMessagePayload): Message =
        apiCall(json) { api.sendMessage(conversationId, payload).message }

    suspend fun deleteMessage(conversationId: String, messageId: String, scope: String) {
        apiCall(json) { api.deleteMessage(conversationId, messageId, DeleteMessageBody(scope)) }
    }

    suspend fun markRead(conversationId: String) {
        apiCall(json) { api.markConversationRead(conversationId) }
    }
}
