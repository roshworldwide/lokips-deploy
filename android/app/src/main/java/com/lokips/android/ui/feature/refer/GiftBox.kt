package com.lokips.android.ui.feature.refer

import android.content.Context
import android.provider.Settings
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.lokips.android.data.model.ReferGiftDto
import com.lokips.android.ui.theme.InterFamily
import kotlinx.coroutines.delay

/**
 * The gift box (pack A8) — **drawn in code, never an image**, at two sizes
 * that share one set of fractions, so the small card box and the big stage box
 * cannot drift apart.
 *
 * Everything except the prize tile is a single [Canvas]; the tile is a real
 * composable on top because it is either a remote image or a letter.
 */
enum class GiftBoxSize(val w: Dp, val h: Dp, val bowHeight: Dp, val prizeTopFraction: Float, val prizeW: Float, val prizeH: Float) {
    /** On the hub's cards. */
    SMALL(88.dp, 108.dp, 34.dp, 0f, 0.58f, 0.46f),

    /** At the top of a campaign page, and in the "Your gift" pop-up. */
    STAGE(176.dp, 208.dp, 50.dp, 0.02f, 0.46f, 0.38f),
}

/** A8's single easing curve. */
private val GiftEasing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

private val RibbonEdge = Color(0xFF8C5400).copy(alpha = 0.28f)
private val BodyShade = Color.Black.copy(alpha = 0.12f)

/** The five confetti pieces: start position, where they travel to, and their turn. */
private data class Confetti(
    val topF: Float,
    val leftF: Float?,
    val rightF: Float?,
    val round: Boolean,
    val color: ConfettiColor,
    val dx: Float,
    val dy: Float,
    val turn: Float,
)

private enum class ConfettiColor { BLUE, RIBBON, PRIZE }

private val CONFETTI = listOf(
    Confetti(0.18f, 0.12f, null, false, ConfettiColor.BLUE, -5.6f, -7.2f, 18f),
    Confetti(0.08f, 0.28f, null, true, ConfettiColor.RIBBON, 0f, -6.4f, 0f),
    Confetti(0.12f, null, 0.18f, false, ConfettiColor.BLUE, 4.8f, -5.6f, -12f),
    Confetti(0.30f, null, 0.08f, true, ConfettiColor.PRIZE, 4f, 2.4f, 0f),
    Confetti(0.26f, 0.06f, null, false, ConfettiColor.RIBBON, -3.2f, 3.2f, 20f),
)

/**
 * True when the phone's "Remove animations" is on (or animations are scaled to
 * zero by a developer setting). A8: no cycling then, and the box stays closed.
 */
@Composable
fun rememberAnimationsRemoved(): Boolean {
    val context = LocalContext.current
    return remember(context) { animationsRemoved(context) }
}

private fun animationsRemoved(context: Context): Boolean =
    runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }.getOrDefault(false)

/**
 * One box, [open] or closed.
 *
 * [instant] skips the movement but still shows the prize — A8's Remove-animations
 * rule for the pop-up, where the gift has to appear or the claim looks lost.
 */
@Composable
fun GiftBox(
    gift: ReferGiftDto?,
    size: GiftBoxSize,
    open: Boolean,
    modifier: Modifier = Modifier,
    instant: Boolean = false,
) {
    val c = referColors
    fun dur(ms: Int) = tween<Float>(if (instant) 0 else ms, easing = GiftEasing)

    val lid by animateFloatAsState(if (open) 1f else 0f, dur(520), label = "lid")
    val prizeFade by animateFloatAsState(if (open) 1f else 0f, dur(280), label = "prizeFade")
    val prizeScale by animateFloatAsState(if (open) 1f else 0.86f, dur(420), label = "prizeScale")
    val confettiFade by animateFloatAsState(if (open) 1f else 0f, dur(200), label = "confettiFade")
    val confettiMove by animateFloatAsState(if (open) 1f else 0f, dur(420), label = "confettiMove")

    Box(
        modifier
            .size(size.w, size.h)
            .semantics { contentDescription = if (open) "Gift opened" else "Gift box" },
    ) {
        // Captured out here on purpose: inside a Canvas block `size` is the
        // DrawScope's pixel Size, which would shadow this enum.
        val box = size
        Canvas(Modifier.size(size.w, size.h)) {
            drawBody(c)
            drawConfetti(c, confettiFade, confettiMove)
            drawLid(c, box, lid)
        }
        PrizeCircle(gift, size, prizeFade, prizeScale)
    }
}

// ── The parts ───────────────────────────────────────────────────────────────

private fun DrawScope.drawBody(c: ReferColors) {
    val w = size.width
    val h = size.height
    val left = 0.14f * w
    val right = 0.86f * w
    val bottom = 0.98f * h
    val height = 0.34f * h
    val top = bottom - height
    val radius = CornerRadius(10.4.dp.toPx())

    val shape = Path().apply {
        addRoundRect(
            androidx.compose.ui.geometry.RoundRect(
                left = left, top = top, right = right, bottom = bottom,
                cornerRadius = radius,
            ),
        )
    }
    drawPath(shape, c.blue)
    clipPath(shape) {
        // A darker band along the bottom edge, so the box reads as a solid
        // object rather than a flat rectangle.
        val band = 7.dp.toPx()
        drawRect(BodyShade, Offset(left, bottom - band), Size(right - left, band))
        drawRibbon(c, left, right, top, height)
    }
}

/** The vertical ribbon, 22% of the width it runs down, with a darker edge each side. */
private fun DrawScope.drawRibbon(c: ReferColors, left: Float, right: Float, top: Float, height: Float) {
    val width = (right - left) * 0.22f
    val x = (left + right) / 2f - width / 2f
    drawRect(c.ribbon, Offset(x, top), Size(width, height))
    val edge = 3.dp.toPx()
    drawRect(RibbonEdge, Offset(x, top), Size(edge, height))
    drawRect(RibbonEdge, Offset(x + width - edge, top), Size(edge, height))
}

/**
 * The lid and its bow, as one group: [progress] 0 is closed, 1 turns it −20°
 * about the point 12% across and 80% down, and slides it clear of the body.
 */
private fun DrawScope.drawLid(c: ReferColors, boxSize: GiftBoxSize, progress: Float) {
    val w = size.width
    val h = size.height
    val left = 0.10f * w
    val right = 0.90f * w
    val top = 0.52f * h
    val height = 0.14f * h
    val lidW = right - left

    val pivot = Offset(left + lidW * 0.12f, top + height * 0.80f)

    translate(left = -lidW * 0.46f * progress, top = -height * 0.08f * progress) {
        rotate(degrees = -20f * progress, pivot = pivot) {
            val shape = Path().apply {
                addRoundRect(
                    androidx.compose.ui.geometry.RoundRect(
                        left = left, top = top, right = right, bottom = top + height,
                        cornerRadius = CornerRadius(8.dp.toPx()),
                    ),
                )
            }
            drawPath(shape, c.blue)
            clipPath(shape) { drawRibbon(c, left, right, top, height) }
            drawBow(c, boxSize, left, right, top, height)
        }
    }
}

private fun DrawScope.drawBow(c: ReferColors, boxSize: GiftBoxSize, left: Float, right: Float, lidTop: Float, lidH: Float) {
    val cx = (left + right) / 2f
    val bowW = (right - left) * 0.72f
    val bowH = boxSize.bowHeight.toPx()
    // The bow's bottom edge sits 22% of the lid's height below the lid's top,
    // so it overlaps the lid rather than floating above it.
    val bowBottom = lidTop + lidH * 0.22f
    val bowTop = bowBottom - bowH

    val loopW = bowW * 0.46f
    val loopH = bowH * 0.72f
    val loopTop = bowTop + 1.6.dp.toPx()
    val stroke = Stroke(width = 3.5.dp.toPx())
    // Both loops turn about the knot, which is where a real bow is tied.
    val knotPoint = Offset(cx, loopTop + loopH)

    rotate(-18f, knotPoint) {
        drawOval(c.ribbon, Offset(cx - loopW, loopTop), Size(loopW, loopH), style = stroke)
    }
    rotate(18f, knotPoint) {
        drawOval(c.ribbon, Offset(cx, loopTop), Size(loopW, loopH), style = stroke)
    }

    val knot = 10.4.dp.toPx()
    drawRoundRect(
        c.ribbon,
        Offset(cx - knot / 2f, bowBottom - knot),
        Size(knot, knot),
        CornerRadius(3.2.dp.toPx()),
    )
}

private fun DrawScope.drawConfetti(c: ReferColors, fade: Float, move: Float) {
    if (fade <= 0f) return
    val w = size.width
    val h = size.height
    val piece = 6.dp.toPx()
    CONFETTI.forEach { p ->
        val x = p.leftF?.let { it * w } ?: (w - p.rightF!! * w - piece)
        val y = p.topF * h
        val at = Offset(x + p.dx.dp.toPx() * move, y + p.dy.dp.toPx() * move)
        val color = when (p.color) {
            ConfettiColor.BLUE -> c.blue
            ConfettiColor.RIBBON -> c.ribbon
            ConfettiColor.PRIZE -> c.prize
        }.copy(alpha = fade)
        if (p.round) {
            drawOval(color, at, Size(piece, piece))
        } else {
            rotate(p.turn * move, Offset(at.x + piece / 2f, at.y + piece / 2f)) {
                drawRoundRect(color, at, Size(piece, piece), CornerRadius(1.3.dp.toPx()))
            }
        }
    }
}

/** The dashed circle the prize sits in, centred over the lid. */
@Composable
private fun BoxScope.PrizeCircle(gift: ReferGiftDto?, size: GiftBoxSize, fade: Float, scale: Float) {
    if (fade <= 0f) return
    val c = referColors
    val w = size.w * size.prizeW
    val h = size.h * size.prizeH
    val top = size.h * size.prizeTopFraction

    Box(
        Modifier
            .align(Alignment.TopCenter)
            .padding(top = top)
            .size(w, h)
            .graphicsLayer {
                this.alpha = fade
                scaleX = scale
                scaleY = scale
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(w, h)) {
            drawOval(c.surface)
            drawOval(
                c.prize,
                style = Stroke(
                    width = 2.dp.toPx(),
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx())),
                ),
            )
        }
        GiftTile(gift, minOf(w, h) * 0.8f)
    }
}

/**
 * A gift's mark: its image, or the "D" that stands for Developer Help.
 *
 * `letter_dark` is the Diwali page's version — ink with a **white** letter.
 * The reference build drew a dark "D" on dark there, which could not be seen.
 */
@Composable
fun GiftTile(gift: ReferGiftDto?, size: Dp, modifier: Modifier = Modifier) {
    val c = referColors
    when {
        gift == null -> Box(modifier.size(size))
        gift.mark == "image" && !gift.imageUrl.isNullOrBlank() -> AsyncImage(
            model = gift.imageUrl,
            contentDescription = null,
            contentScale = ContentScale.Fit,
            modifier = modifier.size(size),
        )
        else -> {
            val dark = gift.mark == "letter_dark"
            Box(
                modifier
                    .size(size)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (dark) c.ink else c.blue),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "D",
                    fontFamily = InterFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = (size.value * 0.5f).sp,
                    color = if (dark) Color.White else c.onBlue,
                )
            }
        }
    }
}

/**
 * The box that opens on each gift in turn (A8 "Cycling"): 0.7 s closed, 1.6 s
 * open, 0.8 s closing, then the next gift.
 *
 * **It cycles every gift, most likely first.** Showing only the headline
 * prizes — which is what the reference build did — makes the rarest gifts look
 * like the usual outcome, and this list is the only place the odds are visible
 * before someone has earned a claim.
 */
@Composable
fun CyclingGiftBox(gifts: List<ReferGiftDto>, size: GiftBoxSize, modifier: Modifier = Modifier) {
    // Out-of-stock gifts are skipped: they cannot be drawn, so showing them
    // would overstate what is on offer.
    val order = remember(gifts) { gifts.filter { it.available }.sortedByDescending { it.chance } }
    val still = rememberAnimationsRemoved()

    var index by remember(order) { mutableIntStateOf(0) }
    var open by remember(order) { mutableStateOf(false) }

    LaunchedEffect(order, still) {
        if (still || order.isEmpty()) return@LaunchedEffect
        while (true) {
            delay(700)
            open = true
            delay(1600)
            open = false
            delay(800)
            index = (index + 1) % order.size
        }
    }

    GiftBox(order.getOrNull(index), size, open = open && !still, modifier = modifier)
}
