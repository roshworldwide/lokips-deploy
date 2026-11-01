package com.lokips.android.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.SubscriptionTier

/**
 * Tier insignia — one seal, two metals.
 *
 * Identical hexagon plate and crown on both tiers; only the colourway changes:
 * crimson for Bureaucrat, cobalt for Portfolio. This replaces the old Material
 * `WorkspacePremium` glyph, which shared nothing but a tint with the web app's
 * outline crown — same tier, two different marks depending on which client you
 * opened. Both platforms now draw the same 24x24 geometry, so a badge reads the
 * same wherever it appears. Keep in sync with the SVG paths in
 * `web/src/components/VerifiedBadge.tsx`.
 *
 * Drawn on a [Canvas] rather than shipped as a vector asset so the gradient,
 * the rim light and the sweep all scale from one source and stay pinned to the
 * web numbers.
 */
@Composable
fun SubscriptionBadge(
    tier: SubscriptionTier,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    val skin = when (tier) {
        SubscriptionTier.PORTFOLIO -> PortfolioInsignia
        SubscriptionTier.BUREAUCRAT -> BureaucratInsignia
        else -> return
    }

    // Below 40dp the 1.5-unit highlight is a smudge rather than a shine, and an
    // infinite transition per feed row is a redraw we get nothing for. Feed-size
    // badges are static; the sweep is for profile and upgrade screens. Mirrors
    // SEAL_SHINE_MIN_PX on web.
    if (size >= SHINE_MIN_SIZE) {
        ShiningInsignia(skin, size, modifier)
    } else {
        StaticInsignia(skin, size, modifier)
    }
}

@Composable
private fun StaticInsignia(skin: Insignia, size: Dp, modifier: Modifier) {
    Canvas(modifier = modifier.size(size).semantics { contentDescription = skin.description }) {
        drawSeal(skin, sweepPhase = null)
    }
}

@Composable
private fun ShiningInsignia(skin: Insignia, size: Dp, modifier: Modifier) {
    // One 0..1 clock; the two sweeps read it at a fixed offset, exactly as the
    // paired CSS keyframe sets do on web.
    val phase by rememberInfiniteTransition(label = "insigniaSweep").animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = SWEEP_DURATION_MS, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "insigniaSweepPhase",
    )
    Canvas(modifier = modifier.size(size).semantics { contentDescription = skin.description }) {
        drawSeal(skin, sweepPhase = phase)
    }
}

/**
 * Paints the whole seal. [sweepPhase] is the 0..1 position of the shine head
 * around the rim, or null for the static form.
 */
private fun DrawScope.drawSeal(skin: Insignia, sweepPhase: Float?) {
    // Everything below is authored against a 24-unit square, same as the SVG
    // viewBox, so one multiplier converts the whole drawing to pixels.
    val unit = size.minDimension / VIEWBOX
    val plate = polygon(PLATE_POINTS, unit)
    val rim = polygon(RIM_POINTS, unit)

    drawPath(
        path = plate,
        brush = Brush.linearGradient(
            colorStops = arrayOf(0f to skin.top, 0.5f to skin.mid, 1f to skin.bottom),
            start = Offset(0f, 0f),
            end = Offset(0f, size.height),
        ),
    )
    drawPath(plate, skin.edge, style = Stroke(width = 0.7f * unit, join = StrokeJoin.Round))

    drawPath(crownPath(unit), skin.crown)

    drawPath(rim, skin.rim.copy(alpha = 0.18f), style = Stroke(width = 0.7f * unit, join = StrokeJoin.Round))

    if (sweepPhase == null) return

    val measure = PathMeasure().apply { setPath(rim, forceClosed = true) }
    if (measure.length <= 0f) return

    // Compose has no Gaussian-blur filter to match the SVG's feGaussianBlur, so
    // the bloom is faked with a wide, near-transparent stroke laid under each
    // highlight. At badge scale it reads the same.
    drawSweep(measure, unit, sweepPhase, TAIL_SPAN, skin.rim.copy(alpha = 0.10f), 3.0f)
    drawSweep(measure, unit, sweepPhase, TAIL_SPAN, skin.rim.copy(alpha = 0.38f), 1.1f)
    // The head runs ahead of the tail by 14% of the perimeter — the -14
    // dashoffset seed in the web keyframes.
    drawSweep(measure, unit, sweepPhase + HEAD_LEAD, HEAD_SPAN, skin.spark.copy(alpha = 0.22f), 4.0f)
    drawSweep(measure, unit, sweepPhase + HEAD_LEAD, HEAD_SPAN, skin.spark, 1.5f)
}

/**
 * Strokes one dash of [span] (a fraction of the perimeter) at [phase] around
 * the measured path, splitting it across the seam so the highlight never
 * visibly restarts mid-lap.
 */
private fun DrawScope.drawSweep(
    measure: PathMeasure,
    unit: Float,
    phase: Float,
    span: Float,
    color: Color,
    width: Float,
) {
    val total = measure.length
    val start = (((phase % 1f) + 1f) % 1f) * total
    val length = span * total
    val stroke = Stroke(width = width * unit, cap = StrokeCap.Round)

    val segment = Path()
    measure.getSegment(start, minOf(start + length, total), segment, startWithMoveTo = true)
    drawPath(segment, color, style = stroke)

    val overshoot = start + length - total
    if (overshoot > 0f) {
        val wrapped = Path()
        measure.getSegment(0f, overshoot, wrapped, startWithMoveTo = true)
        drawPath(wrapped, color, style = stroke)
    }
}

/** Colourway for one tier. Every hex value is shared verbatim with the web badge. */
private data class Insignia(
    val label: String,
    val top: Color,
    val mid: Color,
    val bottom: Color,
    val edge: Color,
    val crown: Color,
    val rim: Color,
    val spark: Color,
) {
    // "{Plan} plan" — what TalkBack reads after a name ("…, Verified, Bureaucrat plan").
    val description: String get() = "$label plan"
}

private val BureaucratInsignia = Insignia(
    label = "Bureaucrat",
    top = Color(0xFFFF9C86),
    mid = Color(0xFFDC2F2A),
    bottom = Color(0xFF8A1014),
    edge = Color(0xFF64090D),
    crown = Color(0xFF45080A),
    rim = Color(0xFFFFD9CD),
    spark = Color(0xFFFFF1EB),
)

private val PortfolioInsignia = Insignia(
    label = "Portfolio",
    top = Color(0xFF8FD1FF),
    mid = Color(0xFF2E7FF0),
    bottom = Color(0xFF0F4EA8),
    edge = Color(0xFF073C82),
    crown = Color(0xFF052A5C),
    rim = Color(0xFFD9EEFF),
    spark = Color(0xFFF2FAFF),
)

/** Design-space side length the coordinates below are expressed in. */
private const val VIEWBOX = 24f
private val SHINE_MIN_SIZE = 40.dp
private const val SWEEP_DURATION_MS = 3400
private const val TAIL_SPAN = 0.22f
private const val HEAD_SPAN = 0.08f
private const val HEAD_LEAD = 0.14f

/** Outer hexagon plate. */
private val PLATE_POINTS = floatArrayOf(
    12f, 1f, 21.5f, 6.5f, 21.5f, 17.5f, 12f, 23f, 2.5f, 17.5f, 2.5f, 6.5f,
)

/** Inset hexagon that the rim light and both sweeps trace. */
private val RIM_POINTS = floatArrayOf(
    12f, 1.8f, 20.83f, 6.9f, 20.83f, 17.1f, 12f, 22.2f, 3.17f, 17.1f, 3.17f, 6.9f,
)

/** Crown silhouette, without the bar beneath it. */
private val CROWN_POINTS = floatArrayOf(
    7.3f, 15.2f, 7.3f, 8f, 10.15f, 10.9f, 12f, 6.8f, 13.85f, 10.9f, 16.7f, 8f, 16.7f, 15.2f,
)

/** Builds a closed polygon from flat x,y pairs in design units. */
private fun polygon(points: FloatArray, unit: Float): Path = Path().apply {
    moveTo(points[0] * unit, points[1] * unit)
    var i = 2
    while (i < points.size) {
        lineTo(points[i] * unit, points[i + 1] * unit)
        i += 2
    }
    close()
}

/** Crown plus the bar under it, as one path — the SVG is a single two-subpath `d`. */
private fun crownPath(unit: Float): Path = polygon(CROWN_POINTS, unit).apply {
    addRect(
        Rect(
            left = 7.3f * unit,
            top = 16.4f * unit,
            right = 16.7f * unit,
            bottom = 18.1f * unit,
        ),
    )
}
