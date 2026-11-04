package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ActivityPayload
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.DeleteMessageBody
import com.lokips.android.data.model.FindOrCreateConversationBody
import com.lokips.android.data.model.GifPage
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.MessageThreadPage
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.ShareRecipientPage
import com.lokips.android.data.model.parseShareRecipients
import com.lokips.android.data.model.PollVotersPage
import com.lokips.android.data.model.PollVotesPayload
import com.lokips.android.data.model.ReactionPayload
import com.lokips.android.data.model.UploadTicketPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.HttpException
import retrofit2.Response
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
            MessageThreadPage(env.messages, env.nextCursor, env.participants, env.pendingRequest || env.incomingRequest, env.activity)
        }

    /** Tells the server what this person is doing in the thread: `typing`, `recording` or `idle` (3 s heartbeat, 8 s TTL). */
    suspend fun activity(conversationId: String, state: String) {
        apiCall(json) { api.postActivity(conversationId, ActivityPayload(state)) }
    }

    suspend fun send(conversationId: String, payload: SendMessagePayload): Message =
        apiCall(json) { api.sendMessage(conversationId, payload).message }

    /**
     * One page of GIFs: trending for a blank [q], a search otherwise. Throws a
     * typed `ApiError.Server(503)` when the server has no GIPHY key, which the
     * picker words as "GIFs are not available".
     */
    suspend fun gifs(q: String, offset: Int): GifPage =
        apiCall(json) { if (q.isBlank()) api.gifsTrending(offset) else api.gifsSearch(q.trim(), offset) }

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
            parseShareRecipients(api.shareRecipients(limit, q?.trim()?.takeIf { it.isNotEmpty() }, cursor), json)
        }

    /** Zeros the viewer's unread count + stamps read_at on the thread. */
    /** WhatsApp-style deletion: "me" hides it locally, "everyone" tombstones it. */
    suspend fun deleteMessage(conversationId: String, messageId: String, scope: String) {
        apiCall(json) { api.deleteMessage(conversationId, messageId, DeleteMessageBody(scope)) }
    }

    suspend fun markRead(conversationId: String) {
        apiCall(json) { api.markConversationRead(conversationId) }
    }

    // ── Messages v2 (handoff 27 Oct 2026, items 2 and 4) ──────────────────────

    /** An upload ticket, then the bytes streamed to its signed URL. Returns the `mediaId` to send. */
    suspend fun uploadAttachment(
        conversationId: String,
        kind: String,
        contentType: String,
        sizeBytes: Long,
        name: String?,
        body: RequestBody,
    ): String = apiCall(json) {
        val ticket = api.messageUploadTicket(UploadTicketPayload(conversationId, kind, contentType, sizeBytes, name))
        val put = api.putMessageUpload(ticket.upload.url, body)
        if (!put.isSuccessful) throw HttpException(put)
        ticket.mediaId
    }

    /** The raw response, so the caller can tell 409 (still being checked) and 410 (removed) apart. */
    suspend fun fileContent(conversationId: String, messageId: String): Response<ResponseBody> =
        apiCall(json) { api.messageFile(conversationId, messageId) }

    suspend fun voiceContent(conversationId: String, messageId: String): Response<ResponseBody> =
        apiCall(json) { api.messageVoice(conversationId, messageId) }

    suspend fun vote(conversationId: String, messageId: String, optionIds: List<String>): Message.PollBlock =
        apiCall(json) { api.votePoll(conversationId, messageId, PollVotesPayload(optionIds)).poll }

    suspend fun pollVoters(conversationId: String, messageId: String, optionId: String, cursor: String? = null): PollVotersPage =
        apiCall(json) { api.pollVoters(conversationId, messageId, optionId, cursor) }

    suspend fun closePoll(conversationId: String, messageId: String): Message.PollBlock =
        apiCall(json) { api.closePoll(conversationId, messageId).poll }

    /** [emoji] null clears the viewer's reaction. Returns the message's reactions afterwards. */
    suspend fun react(conversationId: String, messageId: String, emoji: String?): List<Message.ReactionSummary> =
        apiCall(json) {
            if (emoji == null) api.clearReaction(conversationId, messageId).reactions
            else api.setReaction(conversationId, messageId, ReactionPayload(emoji)).reactions
        }
}
