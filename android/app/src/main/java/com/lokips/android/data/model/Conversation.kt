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
        /**
         * Additive (2026-10-04) so a body-less row can say what it is. All
         * default to null because older servers don't send them — such a row
         * still falls back to "📷 Photo", the pre-2026-10-04 behaviour.
         * [sharedPostMediaType] is the shared post's `mediaType` ("video",
         * "image"…), null when nothing was shared or the post was deleted.
         */
        val mediaUrl: String? = null,
        val sharedPostId: String? = null,
        val sharedPostMediaType: String? = null,
        /**
         * Additive (Blank 67). A tombstone comes back with `body` "" and the
         * media/share/document fields null, so without this flag it fell
         * through to "📷 Photo". [documentName] names a file-only message,
         * which used to read as a photo for the same reason.
         */
        val deletedForEveryone: Boolean = false,
        val documentName: String? = null,
    ) {
        /**
         * Inbox line, minus the "You: " prefix — see [messagePreviewLabel].
         * `sharedPostMediaType` arrives normalized (a legacy clip says
         * "video"), so the type alone decides clip vs post here.
         */
        val label: String
            get() = messagePreviewLabel(
                body = body,
                mediaUrl = mediaUrl,
                sharedPostId = sharedPostId,
                sharedPostIsVideo = sharedPostMediaType.equals("video", ignoreCase = true),
                documentName = documentName,
                deletedForEveryone = deletedForEveryone,
            ).ifEmpty { "📷 Photo" }
    }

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
