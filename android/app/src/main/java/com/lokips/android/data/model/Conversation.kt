package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class Conversation(
    val id: String,
    val createdAt: Long,
    val lastMessageAt: Long? = null,
    val unreadCount: Int,
    val participants: List<UserStub>,
    val lastMessage: Preview? = null,
) {
    @Serializable
    data class Preview(
        val body: String,
        val senderId: String,
        val createdAt: Long,
    )

    fun other(currentUserId: String): UserStub? =
        participants.firstOrNull { it.id != currentUserId }
}

@Serializable
data class ConversationListEnvelope(
    val conversations: List<Conversation>,
)
