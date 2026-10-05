package com.lokips.android.data.model

import com.lokips.android.core.common.MediaKind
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
    /** Tombstoned by "delete for everyone" — shown as "This message was deleted". */
    val deletedForEveryone: Boolean = false,
    /**
     * Migration 047. Both are additive — a client built before the share
     * feature simply ignores them.
     *
     * The pair is deliberately independent: [sharedPostId] stays set while
     * [sharedPost] comes back null once the post is deleted, which is how the
     * card tells "never shared" from "no longer available".
     */
    val sharedPostId: String? = null,
    val sharedPost: SharedPost? = null,
    /** Local-only: the send failed (e.g. recipient blocked me) — red "!" in the bubble. */
    @kotlinx.serialization.Transient val sendFailed: Boolean = false,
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

    /** The hydrated post behind an inbox share card (§3). */
    @Serializable
    data class SharedPost(
        val id: String,
        val media: List<String> = emptyList(),
        val mediaType: String? = null,
        val content: String = "",
        val author: Author? = null,
        /**
         * Additive (Blank 67): `{width, height, duration?}` per media item,
         * parallel to [media], null entries when unknown, `[]` from older
         * servers. Sizes the card before the image arrives (P-g); without it
         * the card measures the media once loaded.
         */
        val mediaMeta: List<MediaDimensions?> = emptyList(),
    ) {
        @Serializable
        data class Author(
            val id: String,
            val username: String = "",
            val name: String = "",
            val avatar: String? = null,
        )

        /** P-f — see [MediaKind]: a legacy clip with no `mediaType` is still a clip. */
        val isVideo: Boolean get() = MediaKind.isVideo(mediaType, firstMediaUrl)
        val firstMediaUrl: String? get() = media.firstOrNull()

        /** A text-only post: rendered as a compact text card, never a black box. */
        val hasMedia: Boolean get() = media.isNotEmpty()

        /** The first item's size when the server knows it, else null. */
        val firstMediaSize: MediaDimensions? get() = mediaMeta.firstOrNull()?.takeIf { it.isKnown }
    }

    /**
     * True if the viewer authored this message — used for right-vs-left
     * alignment in the conversation thread.
     */
    fun isMine(currentUserId: String): Boolean =
        senderId == currentUserId

    /** Approximate one-line preview for quoted-reply chips / the reply bar. */
    val preview: String
        get() = messagePreviewLabel(
            body = body,
            mediaUrl = mediaUrl,
            sharedPostId = sharedPostId,
            sharedPostIsVideo = sharedPost?.isVideo == true,
            documentName = document?.name,
            deletedForEveryone = deletedForEveryone,
        )
}

/**
 * The ONE rule for summarising a message in a line — used by [Message.preview]
 * (reply chips) and [Conversation.Preview.label] (inbox rows), which used to
 * carry separate copies. The inbox copy labelled every empty body "📷 Photo",
 * so a shared clip arrived as "photo sent" on both sides.
 *
 * Blank 67 P-f, the same strings on every client: a tombstone reads "This
 * message was deleted" whatever it once held; otherwise the sender's own words
 * win, and only a body-less message gets a synthetic label. A document is
 * checked before [mediaUrl] because its file also rides in `mediaUrl` — testing
 * that first called every document a photo.
 */
internal fun messagePreviewLabel(
    body: String,
    mediaUrl: String?,
    sharedPostId: String?,
    sharedPostIsVideo: Boolean,
    documentName: String? = null,
    deletedForEveryone: Boolean = false,
): String = when {
    deletedForEveryone -> DELETED_MESSAGE_LABEL
    body.isNotEmpty() -> body
    sharedPostId != null -> if (sharedPostIsVideo) "📹 Shared a clip" else "Shared a post"
    documentName != null -> "📎 $documentName"
    mediaUrl != null -> "📷 Photo"
    else -> ""
}

/** What a "delete for everyone" leaves behind — in the thread and in the inbox. */
internal const val DELETED_MESSAGE_LABEL = "This message was deleted"

@Serializable
data class MessageListEnvelope(
    val messages: List<Message>,
    val nextCursor: String? = null,
    /** Everyone in the thread — lets a brand-new chat title its header before
     *  the conversation has landed in the inbox cache. */
    val participants: List<UserStub> = emptyList(),
)

/**
 * One page of a thread plus that conversation's participants — the domain shape
 * [com.lokips.android.data.repository.MessageRepository] returns. A plain
 * `Page<Message>` can't carry the participants the header needs.
 */
data class MessageThreadPage(
    val messages: List<Message>,
    val nextCursor: String?,
    val participants: List<UserStub>,
)

@Serializable
data class MessageEnvelope(
    val message: Message,
)

/** Body for the delete-message endpoint: scope is "me" or "everyone". */
@Serializable
data class DeleteMessageBody(val scope: String)

/** Body for POST /conversations/:id/messages. */
@Serializable
data class SendMessagePayload(
    val body: String = "",
    val mediaUrl: String? = null,
    val document: Message.DocumentAttachment? = null,
    val replyTo: String? = null,
    /**
     * Share a post into the thread (migration 047). The optional [body] rides
     * along as the sender's note, which the spec renders as a normal bubble
     * ABOVE the card rather than as a caption inside it.
     */
    val sharedPostId: String? = null,
)
