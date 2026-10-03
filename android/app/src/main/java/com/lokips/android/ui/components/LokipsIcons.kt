package com.lokips.android.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/**
 * Outline icons for the Social bottom bar and the drawer (client design
 * 2026-09-30). The design uses thin, round-capped outline icons (the web's
 * lucide set), which Material has no exact match for — so these are drawn from
 * the same 24-unit paths, 2-unit stroke, round caps. `Icon(tint = …)` recolours
 * the stroke like any other icon.
 */
object LokipsIcons {
    /** House with a door — the bottom bar's Home. */
    val House: ImageVector by lazy {
        stroked(
            "House",
            "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8",
            "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
        )
    }

    /** Play triangle in a circle — Clips (the bottom bar and the drawer). */
    val CirclePlay: ImageVector by lazy { stroked("CirclePlay", CIRCLE, "M10 8l6 4-6 4z") }

    /** Clapperboard — the Search "Clips" tab and the clip badge on grid tiles (web's lucide `Clapperboard`). */
    val Clapperboard: ImageVector by lazy {
        stroked(
            "Clapperboard",
            "M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z",
            "m6.2 5.3 3.1 3.9",
            "m12.4 3.4 3.1 4",
            "M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
        )
    }

    /** Up and down arrows in a circle — Opinions. */
    val Opinions: ImageVector by lazy {
        stroked("Opinions", CIRCLE, "M9.5 17V7", "M6.5 10l3-3 3 3", "M14.5 7v10", "M11.5 14l3 3 3-3")
    }

    /** Round speech bubble, tail bottom-left — Messages. */
    val MessageCircle: ImageVector by lazy { stroked("MessageCircle", "M7.9 20A9 9 0 1 0 4 16.1L2 22Z") }

    /**
     * Rounded-rectangle speech bubble, tail dropping from the bottom edge left
     * of centre — Reply, everywhere a reply is meant (action bars, reply
     * threads, reply notifications). Same path as web's `ReplyIcon`.
     */
    val Reply: ImageVector by lazy {
        stroked("Reply", "M6 21v-4a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7z")
    }
}

private const val CIRCLE = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z"

private fun stroked(name: String, vararg paths: String): ImageVector =
    ImageVector.Builder(
        name = name,
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        paths.forEach { d ->
            addPath(
                pathData = addPathNodes(d),
                fill = null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 2f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }
    }.build()
