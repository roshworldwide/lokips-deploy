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

    /**
     * The WhatsApp mark — the ringed speech bubble with the handset inside, as
     * a FILLED glyph (Simple Icons' path, 24-unit grid). Drawn white on
     * WhatsApp green (#25D366) in the Send screen's header (share spec S1,
     * Blank 67 P-h); the generic share glyph that stood in for it read as
     * "share sheet", not WhatsApp.
     */
    val WhatsApp: ImageVector by lazy {
        ImageVector.Builder(
            name = "WhatsApp",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply {
            addPath(pathData = addPathNodes(WHATSAPP), fill = SolidColor(Color.Black))
        }.build()
    }
}

/**
 * Simple Icons' WhatsApp path, with one edit: every arc's two flags are
 * written apart ("0 0 1-5.031", not "0 01-5.031"). Compose's path parser
 * reads a packed "01" as the number 1, which shifts every argument after it
 * and draws a mangled mark.
 */
private const val WHATSAPP =
    "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164" +
        "-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173" +
        "-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025" +
        "-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0" +
        "-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2" +
        " 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248" +
        "-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378" +
        "l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884" +
        " 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413" +
        "-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057" +
        " 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821" +
        " 0 0 0-3.48-8.413Z"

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
