package com.lokips.android.data.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray

// `/drops` (experimental — backend DROPS_ENABLED). Mapped to the Drops
// screen's own models in ui/feature/drops/DropsViewModel.kt.

@Serializable
data class DropDto(
    val id: String,
    /** "photo" | "video". */
    val kind: String = "photo",
    val mediaUrl: String,
    val startSec: Double = 0.0,
    val endSec: Double = 0.0,
    val postedAt: Long = 0,
    val authorId: String,
    val authorName: String = "",
    val authorHandle: String = "",
    val eventId: String? = null,
    val isMine: Boolean = false,
    val isLiked: Boolean = false,
    val canReply: Boolean = true,
    /** Only on the viewer's own drops. */
    val likeCount: Int? = null,
    val viewCount: Int? = null,
    /** The composer's stickers (backend migration 059), kept raw: ui/feature/drops decodes each one on its own. */
    val stickers: JsonArray = JsonArray(emptyList()),
    /** The author's "Disable reply". `canReply` already accounts for it. */
    val repliesOff: Boolean = false,
)

@Serializable
data class DropPersonDto(
    val id: String,
    val name: String = "",
    val handle: String = "",
    val avatar: String? = null,
    val segments: List<DropDto> = emptyList(),
    val unseen: Boolean = false,
)

@Serializable
data class DropEventDto(
    val id: String,
    val name: String,
    val coverUrl: String? = null,
    val location: String = "",
    val hours: Int = 24,
    val createdAt: Long = 0,
    val ownerId: String,
    val segments: List<DropDto> = emptyList(),
    val unseen: Boolean = false,
)

/** `GET /drops/:id/viewers` (owner only): someone who saw the drop, and whether they liked it. */
@Serializable
data class DropViewerDto(
    val id: String,
    val name: String = "",
    val handle: String = "",
    val avatar: String? = null,
    val liked: Boolean = false,
    val viewedAt: Long = 0,
)

@Serializable data class DropsEnvelope(val drops: List<DropDto> = emptyList())
@Serializable data class DropViewersEnvelope(val viewers: List<DropViewerDto> = emptyList())
@Serializable data class DropPeopleEnvelope(val people: List<DropPersonDto> = emptyList())
@Serializable data class DropEventsEnvelope(val events: List<DropEventDto> = emptyList())
@Serializable data class DropEventEnvelope(val event: DropEventDto)
@Serializable data class DropLikePayload(val liked: Boolean)
@Serializable data class DropReplyPayload(val text: String)
@Serializable data class DropSeenPayload(val ring: String)
