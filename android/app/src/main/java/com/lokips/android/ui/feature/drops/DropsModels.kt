package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.compose.ui.graphics.Color
import com.lokips.android.data.model.SubscriptionTier
import kotlin.math.PI

enum class DropMediaKind { PHOTO, VIDEO }

data class DropSegment(
    val id: String,
    val kind: DropMediaKind,
    val mediaUri: Uri,
    val startSec: Double,
    val endSec: Double,
    val postedAtEpochMs: Long,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val eventId: String? = null,
    val isMine: Boolean = false,
    /** The viewer's own like, so the heart reopens filled. */
    val isLiked: Boolean = false,
    /** False on your own drop, on a private account you don't follow, and when its author disabled replies. */
    val canReply: Boolean = true,
    /** The composer's "Disable reply" (backend migration 059). */
    val repliesOff: Boolean = false,
    /** From the server, and only on the viewer's own drops. */
    val likeCount: Int? = null,
    val viewCount: Int? = null,
    /** What the composer placed on it, drawn over the media. */
    val stickers: List<DropSticker> = emptyList(),
    val authorIsVerified: Boolean = false,
    val authorTier: SubscriptionTier = SubscriptionTier.FREE,
    /**
     * Who the author named on this drop (item 3, A2.1). Data, never pixels: the
     * viewer draws them on top, so they work on photo and video alike and stay
     * tappable. The server leaves out anyone the viewer has blocked or who
     * blocked them, so blocks stay invisible.
     */
    val mentions: List<DropMention> = emptyList(),
    /** Set when this drop is someone else's drop added to the author's (A2.4). */
    val reshare: DropReshare? = null,
    /** The media's dominant colour as `#RRGGBB`, measured on the uploader's device; the reshare background reads it. Optional. */
    val color: String? = null,
    /** A video's poster (its first frame, absolute URL), for thumbnails; see [thumbUri]. Optional. */
    val posterUri: String? = null,
) {
    /**
     * What a ring, a still preview or a loading video shows: a video's poster when the server sent one,
     * else the media itself (a photo, or an older video whose first frame Coil's video decoder reads).
     */
    val thumbUri: Uri get() = posterUri?.let(Uri::parse) ?: mediaUri

    /** How long it stays up. The server stores a photo as 0–0, so a photo gets [DropRules.PHOTO_SECONDS]. */
    val lengthMs: Long
        get() = when {
            kind == DropMediaKind.VIDEO -> ((endSec - startSec) * 1000).toLong().coerceAtLeast(500L)
            endSec > startSec -> ((endSec - startSec) * 1000).toLong()
            else -> DropRules.PHOTO_SECONDS * 1000L
        }
}

/** Does the viewer follow a drop's author (item 9, A3). REQUESTED: a private account hasn't answered. */
enum class DropFollowState { NONE, FOLLOWING, REQUESTED }

data class DropPerson(
    val id: String,
    val name: String,
    val handle: String,
    val avatarUri: Uri?,
    val segments: List<DropSegment>,
    val unseen: Boolean,
    val isVerified: Boolean = false,
    val tier: SubscriptionTier = SubscriptionTier.FREE,
)

data class DropEvent(
    val id: String,
    val name: String,
    val coverUri: Uri?,
    val location: String,
    val hours: Int,
    val createdAtEpochMs: Long,
    val ownerId: String,
    val segments: List<DropSegment>,
    val unseen: Boolean,
) {
    val dropCountLabel: String get() = if (segments.size == 1) "1 drop" else "${segments.size} drops"
}

/** One ring the viewer can show. `ringId` is what gets marked as seen. */
sealed interface ViewerRoute {
    val ringId: String

    object Mine : ViewerRoute {
        override val ringId: String = "me"
    }

    data class Person(val id: String) : ViewerRoute {
        override val ringId: String get() = id
    }

    data class Event(val id: String) : ViewerRoute {
        override val ringId: String get() = "event:$id"
    }
}

/** A photo or video picked on the media page, before it is dropped. */
data class PickedMedia(val id: String, val uri: Uri, val kind: DropMediaKind)

/** One item of a post: the media, and the stickers placed on it (only the edited one has any). */
data class DropDraft(
    val media: PickedMedia,
    val stickers: List<DropSticker>,
    /**
     * Item 3, A2.4: the drop this one carries, and where its card landed. Set
     * only by the reshare composer, which is also why a reshare rides the same
     * post path as any other photo drop.
     */
    val reshare: ResharePlacement? = null,
) {

    /**
     * The `meta` part for this draft (item 3, C1), or null when it names nobody
     * and carries nothing.
     *
     * **The one place the two coordinate conventions are converted.** A sticker
     * stores its centre as a percent of the frame and its rotation in degrees;
     * `meta.mentions` wants 0..1 and radians. Getting this backwards puts every
     * pill in the corner, which reads as a dead sticker rather than a unit bug —
     * `DropHitGeometryTest` pins both ends.
     *
     * A mention with no [MentionSticker.userId] is dropped: it came from a draft
     * written before the id was carried, and the server keys on the id. It still
     * shows in the composer's preview, it just cannot notify anyone.
     *
     * The 10-per-drop cap (A2.1) is enforced in the picker; this re-applies it so
     * a draft that somehow holds more cannot 422 the whole upload.
     */
    fun postMeta(): DropPostMeta? {
        val placements = stickers
            .filterIsInstance<MentionSticker>()
            .filter { it.userId.isNotBlank() }
            .distinctBy { it.userId }
            .take(DropRules.MAX_MENTIONS)
            .map { sticker ->
                MentionPlacement(
                    userId = sticker.userId,
                    x = sticker.x / 100f,
                    y = sticker.y / 100f,
                    scale = sticker.scale,
                    rotation = (sticker.rotation / 180f * PI).toFloat(),
                )
            }
        if (placements.isEmpty() && reshare == null) return null
        return DropPostMeta(mentions = placements, reshare = reshare)
    }
}

/** The banner shown while a post uploads. */
data class DropUpload(val label: String, val preview: Uri?)

/** Someone the Mention sticker can name. */
data class MentionHit(val id: String, val name: String, val handle: String, val avatarUri: Uri?)

/**
 * A mention as it comes back on a drop (item 3, C1). [x] and [y] are the
 * sticker's centre, 0..1 across the media frame; [rotation] is radians about
 * that centre. Relative on purpose, so one drop renders the same on every
 * screen size and in the composer's preview.
 */
data class DropMention(
    val userId: String,
    val handle: String,
    val name: String? = null,
    val avatarUri: String? = null,
    val x: Float,
    val y: Float,
    val scale: Float = 1f,
    val rotation: Float = 0f,
)

/** A rectangle in the media's own coordinates, 0..1 on both axes. */
data class NormalizedRect(val x: Float, val y: Float, val w: Float, val h: Float)

/** The drop this one was built from, and where its card sits (item 3, A2.4). */
data class DropReshare(
    val dropId: String,
    val authorId: String,
    val handle: String,
    val name: String? = null,
    val avatarUri: String? = null,
    val rect: NormalizedRect,
    val rotation: Float = 0f,
)

/** One mention being posted: the person, and where the composer put the sticker. */
data class MentionPlacement(
    val userId: String,
    val x: Float,
    val y: Float,
    val scale: Float = 1f,
    val rotation: Float = 0f,
)

/** The reshare being posted: which drop, and where its card landed. */
data class ResharePlacement(val dropId: String, val rect: NormalizedRect, val rotation: Float = 0f)

/**
 * The optional `meta` part of `POST /drops`. Null when a drop names nobody and
 * reshares nothing, which is the common case, so the part is simply omitted.
 */
data class DropPostMeta(
    val mentions: List<MentionPlacement> = emptyList(),
    val reshare: ResharePlacement? = null,
) {
    val isEmpty: Boolean get() = mentions.isEmpty() && reshare == null
}

/** What `GET /drops/:id` answers: one drop, its context, and what may be done with it. */
data class DropLookup(
    val segment: DropSegment,
    val person: DropPerson? = null,
    val event: DropEvent? = null,
    val available: Boolean = true,
    val canReshare: Boolean = false,
)

/** A row of your drop's "Viewed by" sheet. */
data class DropViewerEntry(
    val id: String,
    val name: String,
    val handle: String,
    val avatarUri: Uri?,
    val liked: Boolean,
    val isVerified: Boolean = false,
    val tier: SubscriptionTier = SubscriptionTier.FREE,
)

val EVENT_HOURS = listOf(12, 18, 24, 36, 48)

object DropRules {
    const val VIDEO_CHUNK_SECONDS = 59.0
    const val MAX_DROP_BYTES = 200L * 1024L * 1024L
    const val PEOPLE_PAGE = 8
    const val HEADER_SWAP_MS = 2_000L

    /** A photo drop's length — the prototype's 15 s (its lengths are 15/30/45/60). Never 5. */
    const val PHOTO_SECONDS = 15

    /** The photo seconds chooser's values (item 14); the server caps a photo at 60. */
    val PHOTO_CHOICES = listOf(15, 30, 45, 60)
    const val EVENT_NAME_MAX = 28
    const val EVENT_LOCATION_MAX = 40
    const val REPLY_MAX = 240

    /** How many picks "Your media" keeps between visits; the oldest go first. */
    const val LIBRARY_MAX = 60

    /** Item 3, A2.1: "You can mention up to 10 people in a drop." The server 422s past it. */
    const val MAX_MENTIONS = 10
}

/** The prototype's palette (`styles.css`). The home screen swaps paper/ink/muted for the app theme's. */
object DropsPalette {
    val Blue = Color(0xFF1565F0)
    val BlueSoft = Color(0xFFE8F0FE)
    val Pink = Color(0xFFE23B8A)
    val Ink = Color(0xFF122033)
    val Muted = Color(0xFF5C6B80)
    val Line = Color(0xFFE3EAF3)
    val Wash = Color(0xFFF4F7FB)
    val Paper = Color(0xFFFFFFFF)
    val Silver = Color(0xFFA8B2BF)
    val Stage = Color(0xFF0C1424)
    val StageFg = Color(0xFFF5F8FF)
    val StageDim = Color(0xFFB7C3D6)
}

/** Locked copy: the plural stays even for one — "1 results for “x”". */
fun dropsResultsLabel(count: Int, query: String): String = "$count results for “$query”"

/** Every word of [query] appears in the event's name or location. A blank query matches everything. */
fun DropEvent.matches(query: String): Boolean {
    val hay = "$name $location".lowercase()
    return query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }.all { it in hay }
}

/** Up to six event names or places containing [query], for the suggestions under the search field. */
fun eventSuggestions(events: List<DropEvent>, query: String): List<String> {
    val q = query.trim().lowercase()
    if (q.isEmpty()) return emptyList()
    val seen = HashSet<String>()
    return events.asSequence()
        .flatMap { sequenceOf(it.name, it.location) }
        .filter { label -> label.lowercase().let { it.contains(q) && seen.add(it) } }
        .take(6)
        .toList()
}

/** "Just now", "1 minute ago", "3 hours ago", "2 days ago" — the prototype's wording. */
fun formatAgo(postedAtMs: Long, nowMs: Long = System.currentTimeMillis()): String {
    val min = (nowMs - postedAtMs).coerceAtLeast(0) / 60_000
    if (min < 1) return "Just now"
    if (min < 60) return if (min == 1L) "1 minute ago" else "$min minutes ago"
    val hr = min / 60
    if (hr < 24) return if (hr == 1L) "1 hour ago" else "$hr hours ago"
    val day = hr / 24
    return if (day == 1L) "1 day ago" else "$day days ago"
}
