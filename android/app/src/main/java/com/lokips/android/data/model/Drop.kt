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
    /** Drops v2: the author's seal and plan (handoff 27 Oct 2026, item 6). */
    val authorIsVerified: Boolean = false,
    val authorPlan: SubscriptionTier = SubscriptionTier.FREE,
    /** The viewer's follow state for the author: "none" | "following" | "requested". Absent on your own drops. */
    val authorFollowState: String? = null,
    /** Who the author named (item 3, C1). Empty when nobody. */
    val mentions: List<DropMentionDto> = emptyList(),
    /** Set when this drop carries someone else's (item 3, A2.4). */
    val reshare: DropReshareDto? = null,
    /** The media's dominant colour, e.g. "#6B4A2E". Not sent by the server yet. */
    val color: String? = null,
    /** A video segment's first frame. Not sent by the server yet. */
    val posterUrl: String? = null,
)

/**
 * A mention on a drop (item 3, C1). Positions are 0..1 of the media frame and
 * [rotation] is radians, so one drop looks the same everywhere.
 *
 * Every field but the id is defaulted: a server that adds a mention kind this
 * build cannot place must never fail the whole drop list.
 */
@Serializable
data class DropMentionDto(
    val userId: String,
    val handle: String = "",
    val name: String? = null,
    val avatarUrl: String? = null,
    val x: Float = 0.5f,
    val y: Float = 0.44f,
    val scale: Float = 1f,
    val rotation: Float = 0f,
)

/** A rectangle in the media's own coordinates, 0..1 on both axes. */
@Serializable
data class NormalizedRectDto(
    val x: Float = 0f,
    val y: Float = 0f,
    val w: Float = 1f,
    val h: Float = 1f,
)

/** The original drop carried inside a reshare, and where its card sits. */
@Serializable
data class DropReshareDto(
    val dropId: String,
    val authorId: String = "",
    val handle: String = "",
    val name: String? = null,
    val avatarUrl: String? = null,
    val rect: NormalizedRectDto = NormalizedRectDto(),
    val rotation: Float = 0f,
)

@Serializable
data class DropPersonDto(
    val id: String,
    val name: String = "",
    val handle: String = "",
    val avatar: String? = null,
    val isVerified: Boolean = false,
    val plan: SubscriptionTier = SubscriptionTier.FREE,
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
    /** Badges after the name (item 6). Missing, null or an unknown plan decodes to no badge. */
    val isVerified: Boolean = false,
    val plan: SubscriptionTier = SubscriptionTier.FREE,
    val liked: Boolean = false,
    val viewedAt: Long = 0,
)

@Serializable data class DropsEnvelope(val drops: List<DropDto> = emptyList())
@Serializable data class DropViewersEnvelope(val viewers: List<DropViewerDto> = emptyList())
@Serializable data class DropPeopleEnvelope(val people: List<DropPersonDto> = emptyList())
@Serializable data class DropEventsEnvelope(val events: List<DropEventDto> = emptyList())
@Serializable data class DropEventEnvelope(val event: DropEventDto)
/** `GET /drops/people/:userId` (item 3, C1): one account's live drops, or 404. */
@Serializable data class DropPersonEnvelope(val person: DropPersonDto)

/**
 * `GET /drops/:id` (item 3, C1). `available` and `canReshare` are computed for
 * the viewer at read time, never stored — so they are re-checked right before a
 * reshare is uploaded (A2.4).
 */
@Serializable
data class DropLookupEnvelope(
    val drop: DropDto,
    val person: DropPersonDto? = null,
    val event: DropEventDto? = null,
    val available: Boolean = true,
    val canReshare: Boolean = false,
)

/** `GET /drops/mention-suggestions[?q=]`: people this viewer may name. */
@Serializable data class DropMentionPeopleEnvelope(val people: List<DropMentionCandidateDto> = emptyList())

/**
 * One row of the mention picker. Avatars here are **absolute** — the route says
 * "the app loads them as given" — so they must not be resolved against the base
 * URL the way a drop's relative `mediaUrl` is.
 */
@Serializable
data class DropMentionCandidateDto(
    val id: String,
    val name: String = "",
    val handle: String = "",
    val avatarUrl: String? = null,
)

/**
 * The `meta` text part of `POST /drops` (item 3, C1). Sent only when a drop
 * names someone or carries a reshare; omitted entirely otherwise.
 */
@Serializable
data class DropPostMetaPayload(
    val mentions: List<DropMentionPlacementPayload> = emptyList(),
    val reshare: DropResharePlacementPayload? = null,
)

@Serializable
data class DropMentionPlacementPayload(
    val userId: String,
    val x: Float,
    val y: Float,
    val scale: Float = 1f,
    val rotation: Float = 0f,
)

@Serializable
data class DropResharePlacementPayload(
    val dropId: String,
    val rect: NormalizedRectDto,
    val rotation: Float = 0f,
)

@Serializable data class DropLikePayload(val liked: Boolean)
@Serializable data class DropReplyPayload(val text: String)
@Serializable data class DropSeenPayload(val ring: String)

/** `POST /drops/:id/reports` (item 9, C2). A retry reuses [clientReportId]. */
@Serializable
data class DropReportPayload(
    val clientReportId: String,
    val reason: String,
    val details: String? = null,
    val eventId: String? = null,
    val reasonsVersion: Int = 1,
)

@Serializable
data class DropReportResponse(val alreadyReported: Boolean = false, val hiddenSegmentIds: List<String> = emptyList())
