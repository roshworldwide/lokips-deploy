package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class Message(
    val id: String,
    val conversationId: String,
    val senderId: String,
    val body: String,
    val mediaUrl: String? = null,
    val document: DocumentAttachment? = null,
    val replyTo: String? = null,
    val createdAt: Long,
    val readAt: Long? = null,
    val deletedForEveryone: Boolean = false,
    @kotlinx.serialization.Transient val sendFailed: Boolean = false,
) {
    @Serializable
    data class DocumentAttachment(
        val name: String,
        val size: Int,
    )

    fun isMine(currentUserId: String): Boolean =
        senderId == currentUserId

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
    val participants: List<UserStub> = emptyList(),
)

data class MessageThreadPage(
    val messages: List<Message>,
    val nextCursor: String?,
    val participants: List<UserStub>,
)

@Serializable
data class MessageEnvelope(
    val message: Message,
)

@Serializable
data class DeleteMessageBody(val scope: String)

@Serializable
data class SendMessagePayload(
    val body: String = "",
    val mediaUrl: String? = null,
    val document: Message.DocumentAttachment? = null,
    val replyTo: String? = null,
)
