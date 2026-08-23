package com.lokips.android.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.SubscriptionTier

/**
 * Tier insignia — one seal, two metals (design "lokips-tier-badges-v3",
 * Aug 2026). An identical hexagon + crown on both tiers, distinguished only by
 * colourway: crimson for Bureaucrat, cobalt for Portfolio.
 *
 * Replaces `Icons.Filled.WorkspacePremium`, which carried a standing
 * TODO(design) because Material has no crown glyph and the medal metaphor read
 * as something else entirely. Drawn on a Canvas from the design's 24x24
 * artboard, so it is crisp at any dp and matches iOS/web path-for-path.
 */
@Composable
fun SubscriptionBadge(
    tier: SubscriptionTier,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    val ink = when (tier) {
        SubscriptionTier.PORTFOLIO -> TierInk.Portfolio
        SubscriptionTier.BUREAUCRAT -> TierInk.Bureaucrat
        else -> return
    }
    Canvas(
        modifier = modifier
            .size(size)
            .semantics { contentDescription = ink.label },
    ) {
        // Everything below is authored on the 24x24 artboard; one uniform
        // scale maps it onto whatever dp size the caller asked for.
        val s = this.size.minDimension / 24f
        drawSeal(ink, s)
    }
}

private fun DrawScope.drawSeal(ink: TierInk, s: Float) {
    // Coordinates are transcribed literally from the 24x24 artboard and scaled
    // as they are laid down — simpler and cheaper than building at unit scale
    // and applying a matrix afterwards.
    fun path(build: PathBuilder.() -> Unit): Path =
        Path().also { PathBuilder(it, s).build() }

    val hexagon = path {
        moveTo(12f, 1f); lineTo(21.5f, 6.5f); lineTo(21.5f, 17.5f)
        lineTo(12f, 23f); lineTo(2.5f, 17.5f); lineTo(2.5f, 6.5f); close()
    }
    val crown = path {
        moveTo(7.3f, 15.2f); lineTo(7.3f, 8f); lineTo(10.15f, 10.9f)
        lineTo(12f, 6.8f); lineTo(13.85f, 10.9f); lineTo(16.7f, 8f)
        lineTo(16.7f, 15.2f); close()
        // Base bar beneath the crown.
        moveTo(7.3f, 16.4f); lineTo(16.7f, 16.4f)
        lineTo(16.7f, 18.1f); lineTo(7.3f, 18.1f); close()
    }
    val rim = path {
        moveTo(12f, 1.8f); lineTo(20.83f, 6.9f); lineTo(20.83f, 17.1f)
        lineTo(12f, 22.2f); lineTo(3.17f, 17.1f); lineTo(3.17f, 6.9f); close()
    }

    drawPath(
        hexagon,
        brush = Brush.verticalGradient(ink.stops, startY = 1f * s, endY = 23f * s),
    )
    drawPath(hexagon, color = ink.edge, style = Stroke(width = 0.7f * s, join = StrokeJoin.Round))
    drawPath(crown, color = ink.glyph)
    drawPath(
        rim,
        color = ink.rim.copy(alpha = 0.18f),
        style = Stroke(width = 0.7f * s, join = StrokeJoin.Round),
    )
}

/** Writes artboard coordinates into a [Path], scaling each one on the way in. */
private class PathBuilder(private val path: Path, private val s: Float) {
    fun moveTo(x: Float, y: Float) = path.moveTo(x * s, y * s)
    fun lineTo(x: Float, y: Float) = path.lineTo(x * s, y * s)
    fun close() = path.close()
}

/** Per-tier colourway, lifted verbatim from the design. */
private enum class TierInk(
    val stops: List<Color>,
    val edge: Color,
    val glyph: Color,
    val rim: Color,
    val label: String,
) {
    Bureaucrat(
        stops = listOf(Color(0xFFFF9C86), Color(0xFFDC2F2A), Color(0xFF8A1014)),
        edge = Color(0xFF64090D),
        glyph = Color(0xFF45080A),
        rim = Color(0xFFFFD9CD),
        label = "Bureaucrat tier",
    ),
    Portfolio(
        stops = listOf(Color(0xFF8FD1FF), Color(0xFF2E7FF0), Color(0xFF0F4EA8)),
        edge = Color(0xFF073C82),
        glyph = Color(0xFF052A5C),
        rim = Color(0xFFD9EEFF),
        label = "Portfolio tier",
    ),
}
