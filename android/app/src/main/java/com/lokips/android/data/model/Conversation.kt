package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * One DM thread. Mirrors the conversation row returned by GET /conversations
 * (already decorated with `participants`, `lastMessage`, and per-user
 * `unreadCount`).
 */
@Serializable
data class Conversation(
    val id: String,
    val createdAt: Long,
    val lastMessageAt: Long? = null,
    val unreadCount: Int,
    val participants: List<UserStub>,
    val lastMessage: Preview? = null,
) {
    /**
     * Slimmer last-message preview used by the inbox row. The full message
     * object lives in the conversation's messages thread.
     */
    @Serializable
    data class Preview(
        val body: String,
        val senderId: String,
        val createdAt: Long,
    )

    /**
     * Returns the other participant from the viewer's perspective.
     * 1:1 conversations only have two participants; the model still
     * represents this as a list so group DMs can land later without
     * a schema migration.
     */
    fun other(currentUserId: String): UserStub? =
        participants.firstOrNull { it.id != currentUserId }
}

/** Envelope wrapper for GET /conversations. */
@Serializable
data class ConversationListEnvelope(
    val conversations: List<Conversation>,
)

// Response from POST /conversations { targetUserId } (`{ conversationId, created }`)
// lives in the centralized Responses.kt as `FindOrCreateConversationResponse`.
