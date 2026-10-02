package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.DeleteMessageBody
import com.lokips.android.data.model.FindOrCreateConversationBody
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.MessageThreadPage
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.ShareRecipientPage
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

    /**
     * Paginated thread; the backend returns each page oldest-first. The
     * response also carries the conversation's participants, which is the only
     * way a brand-new chat (not yet in the inbox cache) can title its header.
     */
    suspend fun messages(conversationId: String, cursor: String?, limit: Int = 50): MessageThreadPage =
        apiCall(json) {
            val env = api.messages(conversationId, limit, cursor)
            MessageThreadPage(env.messages, env.nextCursor, env.participants)
        }

    suspend fun send(conversationId: String, payload: SendMessagePayload): Message =
        apiCall(json) { api.sendMessage(conversationId, payload).message }

    /**
     * One page of the Send video "Search people" list (§4). A blank [q] is the
     * default list — followers first — which is what the screen shows before
     * anyone types. [cursor] continues the previous page; null back means the end.
     */
    suspend fun shareRecipients(
        q: String? = null,
        cursor: String? = null,
        limit: Int = 20,
    ): ShareRecipientPage =
        apiCall(json) {
            val env = api.shareRecipients(limit, q?.trim()?.takeIf { it.isNotEmpty() }, cursor)
            ShareRecipientPage(env.recipients, env.nextCursor)
        }

    /** Zeros the viewer's unread count + stamps read_at on the thread. */
    /** WhatsApp-style deletion: "me" hides it locally, "everyone" tombstones it. */
    suspend fun deleteMessage(conversationId: String, messageId: String, scope: String) {
        apiCall(json) { api.deleteMessage(conversationId, messageId, DeleteMessageBody(scope)) }
    }

    suspend fun markRead(conversationId: String) {
        apiCall(json) { api.markConversationRead(conversationId) }
    }
}
