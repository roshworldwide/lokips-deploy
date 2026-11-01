package com.lokips.android.data.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import kotlin.math.roundToInt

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
    /**
     * Messages v2 (backend migrations 064–066, handoff 27 Oct 2026 items 2 and 4).
     * Absent on a plain text message. The blocks stay raw JSON and decode one at
     * a time ([voiceBlock], [fileBlock], [pollBlock]), so a block this build
     * can't read degrades that one bubble instead of failing the whole thread.
     */
    val type: String? = null,
    /** Always sent with [type]: what an app that can't draw [type] shows. */
    val fallbackText: String? = null,
    val clientId: String? = null,
    val voice: JsonElement? = null,
    val file: JsonElement? = null,
    val poll: JsonElement? = null,
    val reactions: JsonElement? = null,
    /**
     * Item 3, C2: the drop this message is about, when [type] is
     * `drop_mention`. Raw like the other blocks, so a shape this build can't
     * read falls back to [fallbackText] instead of breaking the thread.
     */
    val dropMention: JsonElement? = null,
) {
    val voiceBlock: VoiceBlock? get() = voice.decodeBlock()
    val fileBlock: FileBlock? get() = file.decodeBlock()
    val pollBlock: PollBlock? get() = poll.decodeBlock()
    val reactionList: List<ReactionSummary> get() = reactions.decodeBlock() ?: emptyList()
    val dropMentionBlock: DropMentionBlock? get() = dropMention.decodeBlock()

    /** A type this build doesn't draw: shown as the "needs the latest version" line (item 2, A12). */
    val isUnknownType: Boolean get() = type != null && type !in KNOWN_MESSAGE_TYPES

    @Serializable
    data class VoiceBlock(
        val mediaId: String = "",
        val status: String = "ready",
        val url: String? = null,
        val durationSec: Double = 0.0,
        val waveform: List<Int> = emptyList(),
    )

    /**
     * Item 3, A2.3 / C2: "Mentioned you in their drop", as a card in the 1:1
     * conversation with the author.
     *
     * [available] and [canReshare] are computed per viewer at read time and
     * never stored: `available` goes false once the drop expires or is deleted
     * (the message stays, the card shows the unavailable state), and
     * `canReshare` is true only for the mentioned person, while the drop is
     * live, on a public account with no block either way.
     */
    @Serializable
    data class DropMentionBlock(
        val dropId: String = "",
        val authorId: String = "",
        val authorHandle: String = "",
        val mentionedUserId: String = "",
        val mentionedHandle: String = "",
        val eventId: String? = null,
        val eventName: String? = null,
        /** "photo" | "video". */
        val kind: String = "photo",
        /** Private media: loaded like any other signed message thumbnail. */
        val thumbnailUrl: String? = null,
        val available: Boolean = true,
        val canReshare: Boolean = false,
    )

    /** No URL: the file downloads through `GET …/messages/:id/file`, which refuses it until it's scanned. */
    @Serializable
    data class FileBlock(
        val mediaId: String = "",
        val name: String = "file",
        val ext: String = "",
        val mimeType: String = "application/octet-stream",
        val sizeBytes: Long = 0,
        /** pending | clean | removed. */
        val scanStatus: String = "clean",
    )

    @Serializable
    data class PollBlock(
        val id: String = "",
        val question: String = "",
        val multiple: Boolean = true,
        val closed: Boolean = false,
        val totalVoters: Int = 0,
        val options: List<Option> = emptyList(),
    ) {
        @Serializable
        data class Option(
            val id: String,
            val text: String = "",
            val votes: Int = 0,
            val mine: Boolean = false,
            /** The most recent voters, three at most. */
            val voters: List<Voter> = emptyList(),
        )
    }

    @Serializable
    data class Voter(
        val id: String,
        val name: String = "",
        val handle: String = "",
        val avatarUrl: String? = null,
        /** Badges after the name (item 6); only the voters list sends them, so the bubble's three faces carry none. */
        val isVerified: Boolean = false,
        val plan: SubscriptionTier = SubscriptionTier.FREE,
    )

    @Serializable
    data class ReactionSummary(val emoji: String, val count: Int = 1, val mine: Boolean = false)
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
    ) {
        @Serializable
        data class Author(
            val id: String,
            val username: String = "",
            val name: String = "",
            val avatar: String? = null,
        )

        val isVideo: Boolean get() = mediaType == "video"
        val firstMediaUrl: String? get() = media.firstOrNull()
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
            type = type,
            voiceDurationSec = voiceBlock?.durationSec,
            fileName = fileBlock?.name,
            pollQuestion = pollBlock?.question,
        )
}

/** What this build draws (item 2, C1). Anything else gets the "needs the latest version" line. */
internal val KNOWN_MESSAGE_TYPES = setOf("text", "image", "video", "voice", "file", "poll", "gif", "drop_mention")

internal val messageBlockJson = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false; isLenient = true }

/** One v2 block, or null when it's missing or this build can't read it. */
internal inline fun <reified T> JsonElement?.decodeBlock(): T? =
    this?.let { runCatching { messageBlockJson.decodeFromJsonElement<T>(it) }.getOrNull() }

/** "0:12", "1:05", "10:00". */
internal fun voiceClock(seconds: Double): String {
    val s = seconds.coerceAtLeast(0.0).roundToInt()
    return "%d:%02d".format(s / 60, s % 60)
}

/**
 * The ONE rule for summarising a message in a line — used by [Message.preview]
 * (reply chips) and [Conversation.Preview.line] (inbox rows), which used to
 * carry separate copies. No emoji (handoff 27 Oct 2026, items 2 A11 and 3 A1).
 *
 * The sender's own words win; only a body-less message gets a synthetic label.
 * A document is checked before [mediaUrl] because its file also rides in
 * `mediaUrl` — testing that first called every document a photo.
 */
internal fun messagePreviewLabel(
    body: String,
    mediaUrl: String?,
    sharedPostId: String?,
    sharedPostIsVideo: Boolean,
    documentName: String? = null,
    type: String? = null,
    voiceDurationSec: Double? = null,
    fileName: String? = null,
    pollQuestion: String? = null,
): String = when {
    body.isNotEmpty() -> body
    sharedPostId != null -> if (sharedPostIsVideo) "Sent a clip" else "Sent a post"
    type == "voice" -> voiceDurationSec?.takeIf { it > 0 }?.let { "Voice message (${voiceClock(it)})" } ?: "Voice message"
    type == "poll" -> pollQuestion?.let { "Poll: $it" } ?: "Poll"
    type == "file" || documentName != null -> (fileName ?: documentName)?.let { "File: $it" } ?: "File"
    type == "gif" -> "GIF"
    type == "drop_mention" -> "Mentioned you in their drop"
    type == "video" -> "Video"
    type == "image" || mediaUrl != null -> "Photo"
    else -> ""
}

@Serializable
data class MessageListEnvelope(
    val messages: List<Message>,
    val nextCursor: String? = null,
    /** Everyone in the thread — lets a brand-new chat title its header before
     *  the conversation has landed in the inbox cache. */
    val participants: List<UserStub> = emptyList(),
    /** Messages v2: a message request either way (only text until accepted). */
    val pendingRequest: Boolean = false,
    val incomingRequest: Boolean = false,
    /**
     * Who else is typing or recording right now (backend `activityFor`: never the viewer, empty
     * during a request, across a block, or when the viewer turned their own indicator off).
     * Additive: an older server omits it.
     */
    val activity: List<ActivityEntry> = emptyList(),
)

/** One person's live state in a thread: `state` is `typing` or `recording` (anything else is ignored). */
@Serializable
data class ActivityEntry(val userId: String = "", val state: String = "")

/** Body for `POST /conversations/:id/activity` — `state` is `typing`, `recording` or `idle`. */
@Serializable
data class ActivityPayload(val state: String)

/**
 * One page of a thread plus that conversation's participants — the domain shape
 * [com.lokips.android.data.repository.MessageRepository] returns. A plain
 * `Page<Message>` can't carry the participants the header needs.
 */
data class MessageThreadPage(
    val messages: List<Message>,
    val nextCursor: String?,
    val participants: List<UserStub>,
    val isRequest: Boolean = false,
    val activity: List<ActivityEntry> = emptyList(),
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
    /** Composer v2 (item 2, C6): a retry with the same id returns the first message, never a copy. */
    val clientId: String? = null,
    val type: String? = null,
    /** One upload ticket's `mediaId` for image / video / voice / file. */
    val mediaIds: List<String>? = null,
    val voice: VoiceDraft? = null,
    val poll: PollDraft? = null,
)

@Serializable
data class VoiceDraft(val durationSec: Double, val waveform: List<Int>)

@Serializable
data class PollDraft(val question: String, val options: List<String>, val multiple: Boolean)

/** `POST /messages/uploads` (item 2, C3). */
@Serializable
data class UploadTicketPayload(
    val conversationId: String,
    val kind: String,
    val contentType: String,
    val sizeBytes: Long,
    val name: String? = null,
)

@Serializable
data class UploadTicket(val mediaId: String, val upload: Target) {
    @Serializable
    data class Target(val method: String = "PUT", val url: String, val headers: Map<String, String> = emptyMap())
}

@Serializable
data class PollVotesPayload(val optionIds: List<String>)

@Serializable
data class PollEnvelope(val poll: Message.PollBlock)

@Serializable
data class PollVotersPage(val items: List<Item> = emptyList(), val nextCursor: String? = null) {
    @Serializable
    data class Item(val user: Message.Voter, val votedAt: String = "")
}

@Serializable
data class ReactionPayload(val emoji: String)

@Serializable
data class ReactionsEnvelope(val reactions: List<Message.ReactionSummary> = emptyList())
