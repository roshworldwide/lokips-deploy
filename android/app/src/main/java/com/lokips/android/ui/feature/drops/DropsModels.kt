package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight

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
    /** False on a private account's drop the viewer doesn't follow: only followers can reply. */
    val canReply: Boolean = true,
    /** From the server, and only on the viewer's own drops. */
    val likeCount: Int? = null,
    val viewCount: Int? = null,
)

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

/** What the full-screen viewer is showing. `ringId` is what gets marked as seen. */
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

val EVENT_HOURS = listOf(12, 18, 24, 36, 48)

object DropRules {
    const val VIDEO_CHUNK_SECONDS = 59.0
    const val MAX_DROP_BYTES = 200L * 1024L * 1024L
    const val PEOPLE_PAGE = 8
    const val HEADER_SWAP_MS = 2_000L

    /** How long a photo stays on screen before the viewer moves on. */
    const val PHOTO_MS = 5_000L
}

object DropsPalette {
    val Blue = Color(0xFF1565F0)
    val Pink = Color(0xFFE23B8A)
    val Ink = Color(0xFF122033)
    val Silver = Color(0xFFA8B2BF)
    val Stage = Color(0xFF0C1424)
}

/**
 * Fonts for the text tool. System fonts only, so nothing is downloaded or bundled.
 * Do not add Google Fonts or other downloadable fonts.
 */
enum class DropTextFont(val label: String, val family: FontFamily, val weight: FontWeight) {
    CLASSIC("Classic", FontFamily.SansSerif, FontWeight.SemiBold),
    STRONG("Strong", FontFamily.SansSerif, FontWeight.Black),
    SERIF("Serif", FontFamily.Serif, FontWeight.Bold),
    MONO("Mono", FontFamily.Monospace, FontWeight.Medium),
}

/** "1 result for “x”", "3 results for “x”". */
fun dropsResultsLabel(count: Int, query: String): String =
    if (count == 1) "1 result for “$query”" else "$count results for “$query”"
