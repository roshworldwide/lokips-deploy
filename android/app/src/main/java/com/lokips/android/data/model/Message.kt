package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/** One message in a conversation. Mirrors `messages` row. */
@Serializable
data class Message(
    val id: String,
    val conversationId: String,
    val senderId: String,
    val body: String,
    val mediaUrl: String? = null,
    val document: DocumentAttachment? = null,
    val replyTo: String? = null,   // ID of the message being quoted
    val createdAt: Long,
    val readAt: Long? = null,
) {
    /**
     * File-style attachment. The actual file lives in `mediaUrl` (uploaded
     * via /uploads); `name` + `size` are metadata for the bubble preview.
     */
    @Serializable
    data class DocumentAttachment(
        val name: String,
        val size: Int,
    )

    /**
     * True if the viewer authored this message — used for right-vs-left
     * alignment in the conversation thread.
     */
    fun isMine(currentUserId: String): Boolean =
        senderId == currentUserId

    /** Approximate one-line preview for inbox rows / quoted-reply chips. */
    val preview: String
        get() {
            if (body.isNotEmpty()) return body
            if (mediaUrl != null) return "📷 Photo"
            document?.let { return "📎 ${it.name}" }
            return ""
        }
}

@Serializable
data class MessageListEnvelope(
    val messages: List<Message>,
    val nextCursor: String? = null,
)

@Serializable
data class MessageEnvelope(
    val message: Message,
)

/** Body for POST /conversations/:id/messages. */
@Serializable
data class SendMessagePayload(
    val body: String = "",
    val mediaUrl: String? = null,
    val document: Message.DocumentAttachment? = null,
    val replyTo: String? = null,
)
