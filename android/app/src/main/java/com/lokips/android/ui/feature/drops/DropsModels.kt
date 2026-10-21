package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.compose.ui.graphics.Color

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
) {
    /** How long it stays up. The server stores a photo as 0–0, so a photo gets [DropRules.PHOTO_SECONDS]. */
    val lengthMs: Long
        get() = when {
            kind == DropMediaKind.VIDEO -> ((endSec - startSec) * 1000).toLong().coerceAtLeast(500L)
            endSec > startSec -> ((endSec - startSec) * 1000).toLong()
            else -> DropRules.PHOTO_SECONDS * 1000L
        }
}

data class DropPerson(
    val id: String,
    val name: String,
    val handle: String,
    val avatarUri: Uri?,
    val segments: List<DropSegment>,
    val unseen: Boolean,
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
data class DropDraft(val media: PickedMedia, val stickers: List<DropSticker>)

/** The banner shown while a post uploads. */
data class DropUpload(val label: String, val preview: Uri?)

/** Someone the Mention sticker can name. */
data class MentionHit(val id: String, val name: String, val handle: String, val avatarUri: Uri?)

/** A row of your drop's "Viewed by" sheet. */
data class DropViewerEntry(val id: String, val name: String, val handle: String, val avatarUri: Uri?, val liked: Boolean)

val EVENT_HOURS = listOf(12, 18, 24, 36, 48)

object DropRules {
    const val VIDEO_CHUNK_SECONDS = 59.0
    const val MAX_DROP_BYTES = 200L * 1024L * 1024L
    const val PEOPLE_PAGE = 8
    const val HEADER_SWAP_MS = 2_000L

    /** A photo drop's length — the prototype's 15 s (its lengths are 15/30/45/60). Never 5. */
    const val PHOTO_SECONDS = 15
    const val EVENT_NAME_MAX = 28
    const val EVENT_LOCATION_MAX = 40
    const val REPLY_MAX = 240

    /** How many picks "Your media" keeps between visits; the oldest go first. */
    const val LIBRARY_MAX = 60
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
