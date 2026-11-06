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

    /** Open box with an arrow rising out of it — Share (lucide `Share`, the iOS share glyph). */
    val Share: ImageVector by lazy {
        stroked("Share", "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8", "m16 6-4-4-4 4", "M12 2v13")
    }

    /** Two chasing arrows — Repost (lucide `Repeat2`). */
    val Repost: ImageVector by lazy {
        stroked(
            "Repost",
            "m2 9 3-3 3 3", "M13 18H7a2 2 0 0 1-2-2V6",
            "m22 15-3 3-3-3", "M11 6h6a2 2 0 0 1 2 2v10",
        )
    }

    /** Megaphone — Ads Office (lucide `Megaphone`). */
    val Megaphone: ImageVector by lazy {
        stroked("Megaphone", "m3 11 18-5v12L3 14v-3z", "M11.6 16.8a3 3 0 1 1-5.8-1.6")
    }

    /** A drop with a plus inside a ring broken on the diagonals — Drops, the bottom bar's middle item. */
    val Drops: ImageVector by lazy {
        stroked(
            "Drops",
            "M7 3.34A10 10 0 0 1 17 3.34", "M20.66 7A10 10 0 0 1 20.66 17",
            "M17 20.66A10 10 0 0 1 7 20.66", "M3.34 17A10 10 0 0 1 3.34 7",
            "M12 6C10.5 8 7.5 10.9 7.5 13.5a4.5 4.5 0 0 0 9 0C16.5 10.9 13.5 8 12 6z",
            "M12 12.25v2.5", "M10.75 13.5h2.5",
        )
    }

    /** Round speech bubble, tail bottom-left — Messages. */
    val MessageCircle: ImageVector by lazy { stroked("MessageCircle", "M7.9 20A9 9 0 1 0 4 16.1L2 22Z") }

    /** Outline magnifying glass — the bottom bar's Search (handoff 27 Oct 2026, item 12). */
    val Search: ImageVector by lazy { stroked("Search", "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z", "M20 20l-4.2-4.2") }

    /**
     * Rounded-rectangle speech bubble, tail dropping from the bottom edge left
     * of centre — Reply, everywhere a reply is meant (action bars, reply
     * threads, reply notifications). Same path as web's `ReplyIcon`.
     */
    val Reply: ImageVector by lazy {
        stroked("Reply", "M6 21v-4a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7z")
    }

    /**
     * Two people handing over a gift inside a circle, with a ribbon under it —
     * Refer & User Fest (the artwork the owner sent, 4 Nov 2026), redrawn on
     * the same 24-unit grid as the rest of this set so it sits at the drawer's
     * stroke weight instead of arriving as a flat raster at one size.
     *
     * The source art is thin black line work on white; a PNG would have shown
     * black-on-black in dark mode and could not be tinted.
     */
    val ReferGift: ImageVector by lazy {
        stroked(
            "ReferGift",
            // Left person: head, then shoulders + the arm reaching in.
            "M4.4 5.4a1.85 1.85 0 1 0 0 3.7a1.85 1.85 0 1 0 0-3.7z",
            "M1.6 17.2v-6a2.8 2.8 0 0 1 5.6 0v1.1",
            "M3 12.6c.5 1.5 1.6 2.7 3.1 3.3",
            // Right person, mirrored.
            "M19.6 5.4a1.85 1.85 0 1 0 0 3.7a1.85 1.85 0 1 0 0-3.7z",
            "M22.4 17.2v-6a2.8 2.8 0 0 0-5.6 0v1.1",
            "M21 12.6c-.5 1.5-1.6 2.7-3.1 3.3",
            // The circle between them, and the gift inside it: lid, box, bow.
            "M12 9.4a5.3 5.3 0 1 0 0 10.6a5.3 5.3 0 1 0 0-10.6z",
            "M9.7 14.1h4.6v3.6H9.7z",
            "M12 14.1v3.6",
            "M12 14.1c-1.3 0-1.9-.6-1.9-1.2s.7-.9 1.2-.5c.4.4.7 1 .7 1.7z",
            "M12 14.1c1.3 0 1.9-.6 1.9-1.2s-.7-.9-1.2-.5c-.4.4-.7 1-.7 1.7z",
            // The ribbon tails below.
            "M8.2 19.7v2.7l1.9-.9l1.9.9v-2.7",
            "M15.8 19.7v2.7l-1.9-.9l-1.9.9",
        )
    }
}

private const val CIRCLE = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z"

internal fun stroked(name: String, vararg paths: String): ImageVector =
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
