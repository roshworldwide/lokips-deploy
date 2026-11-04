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
    /**
     * Messages v2: I sent a request they haven't accepted ([pendingRequest]), or
     * they sent me one ([incomingRequest]). Until it's accepted only text goes
     * through (item 2, A3); the server refuses the rest.
     */
    val pendingRequest: Boolean = false,
    val incomingRequest: Boolean = false,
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
         * default to null because older servers don't send them.
         * [sharedPostMediaType] is the shared post's `mediaType` ("video",
         * "image"…), null when nothing was shared or the post was deleted.
         */
        val mediaUrl: String? = null,
        val sharedPostId: String? = null,
        val sharedPostMediaType: String? = null,
        val documentName: String? = null,
        val deletedForEveryone: Boolean = false,
        /** Messages v2 preview fields (backend `previewExtras`). */
        val type: String? = null,
        val voiceDurationSec: Double? = null,
        val fileName: String? = null,
        val pollQuestion: String? = null,
        val shared: Shared? = null,
        val dropMention: DropMention? = null,
    ) {
        /** [authorHandle] is whoever made the clip or post, not whoever shared it; absent when they're unavailable. */
        @Serializable
        data class Shared(val kind: String = "post", val authorHandle: String? = null, val available: Boolean = true)

        @Serializable
        data class DropMention(val mentionedHandle: String? = null)

        /** The last message's own label, minus any "You: " — see [messagePreviewLabel]. */
        val label: String
            get() = messagePreviewLabel(
                body = body,
                mediaUrl = mediaUrl,
                sharedPostId = sharedPostId,
                sharedPostIsVideo = sharedPostMediaType == "video" || shared?.kind == "clip",
                documentName = documentName,
                type = type,
                voiceDurationSec = voiceDurationSec,
                fileName = fileName,
                pollQuestion = pollQuestion,
            ).ifEmpty { if (deletedForEveryone) "This message was deleted" else "Photo" }

        /**
         * The inbox row's line (handoff 27 Oct 2026, item 3 A1): "Sent a clip by
         * @riya" from them, "You: Sent a clip" from me, "Sent a clip" when the
         * author is unavailable. No emoji.
         */
        fun line(viewerId: String): String {
            val mine = senderId == viewerId
            if (body.isEmpty() && sharedPostId != null) {
                val what = if (sharedPostMediaType == "video" || shared?.kind == "clip") "clip" else "post"
                val handle = shared?.takeIf { it.available }?.authorHandle?.takeIf { it.isNotBlank() }
                return when {
                    mine -> "You: Sent a $what"
                    handle != null -> "Sent a $what by @$handle"
                    else -> "Sent a $what"
                }
            }
            if (type == "drop_mention") {
                return if (mine) {
                    dropMention?.mentionedHandle?.let { "You mentioned @$it in your drop" } ?: "You mentioned someone in your drop"
                } else {
                    "Mentioned you in their drop"
                }
            }
            return (if (mine) "You: " else "") + label
        }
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
