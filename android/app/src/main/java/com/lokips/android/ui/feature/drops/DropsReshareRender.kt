package com.lokips.android.ui.feature.drops

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import androidx.annotation.ColorInt
import androidx.core.graphics.ColorUtils
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min

/**
 * Item 3, A2.4: flattening "Add to your drop" into the photo that gets posted.
 *
 * The posted drop is a **photo**, not a live composition — so the background,
 * the card and the card's own header are drawn into one 1080 x 1920 JPEG here,
 * while mention stickers deliberately stay out of it: those travel as
 * `meta.mentions` so the viewer can keep them tappable (A2.5).
 *
 * Every measurement is a fraction of the canvas, exactly as it is on screen, so
 * the posted image matches the preview on any phone. That is the whole reason
 * A2.4 specifies the shadow and the header in percentages.
 */
internal object DropReshareRender {

    /** A2.4: the posted image's size, and its quality. */
    const val OUT_WIDTH = 1080
    const val OUT_HEIGHT = 1920
    const val QUALITY = 85

    /** The card's frame at scale 1: centred, 78 % of the canvas width (A2.4). */
    const val CARD_FRACTION = 0.78f

    /** A2.4's gesture limits. The card cannot be deleted, only moved. */
    const val MIN_SCALE = 0.5f
    const val MAX_SCALE = 1.6f

    /** Fallback background when the media has no colour of its own (A2.4). */
    @ColorInt private const val STAGE_TOP = 0xFF0C1424.toInt()

    @ColorInt private const val STAGE_BOTTOM = 0xFF1A2333.toInt()

    /**
     * The card's frame in canvas fractions for a given placement.
     *
     * [cx]/[cy] are the card's centre as fractions; [scale] grows it about that
     * centre. The result is the rect *after* scaling and *before* rotation,
     * which is exactly what `meta.reshare.rect` means (C1) — so the same
     * function feeds both the renderer and the payload, and they cannot drift.
     */
    fun cardRect(cx: Float, cy: Float, scale: Float): NormalizedRect {
        // 9:16 card inside a 9:16 canvas: equal fractions on both axes.
        val w = CARD_FRACTION * scale
        val h = CARD_FRACTION * scale
        return NormalizedRect(x = cx - w / 2f, y = cy - h / 2f, w = w, h = h)
    }

    /**
     * A2.4's background: the media's dominant colour at the top to the same
     * colour 35 % darker at the bottom.
     *
     * [color] is the drop's `color` field (measured on the uploader's device, see
     * `DropsMediaProbe.kt`) when it has one; older drops fall back to
     * [averageColor] over the thumbnail — and failing that, the stage colours,
     * which is what the prototype used.
     */
    @ColorInt
    fun backgroundTop(@ColorInt color: Int?): Int = color ?: STAGE_TOP

    @ColorInt
    fun backgroundBottom(@ColorInt color: Int?): Int =
        if (color == null) STAGE_BOTTOM else darken(color, 0.35f)

    /** [fraction] of the way to black, keeping the alpha. */
    @ColorInt
    fun darken(@ColorInt color: Int, fraction: Float): Int =
        ColorUtils.blendARGB(color, 0xFF000000.toInt(), fraction.coerceIn(0f, 1f))

    /**
     * The mean colour of [bitmap], sampled on a grid rather than per pixel: a
     * 1080 x 1920 thumbnail is 2 million pixels, and the answer is the same to
     * the eye from a few thousand.
     */
    @ColorInt
    fun averageColor(bitmap: Bitmap, samplesPerAxis: Int = 32): Int {
        var r = 0L
        var g = 0L
        var b = 0L
        var n = 0
        val stepX = max(1, bitmap.width / samplesPerAxis)
        val stepY = max(1, bitmap.height / samplesPerAxis)
        var y = 0
        while (y < bitmap.height) {
            var x = 0
            while (x < bitmap.width) {
                val p = bitmap.getPixel(x, y)
                r += (p shr 16) and 0xFF
                g += (p shr 8) and 0xFF
                b += p and 0xFF
                n++
                x += stepX
            }
            y += stepY
        }
        if (n == 0) return STAGE_TOP
        return (0xFF shl 24) or ((r / n).toInt() shl 16) or ((g / n).toInt() shl 8) or (b / n).toInt()
    }

    /**
     * Draws the whole canvas and returns it as JPEG bytes.
     *
     * @param media the original drop's photo (a video's frame at its start).
     * @param rect the card's frame in canvas fractions, from [cardRect].
     * @param rotationRadians about the card's centre.
     * @param handle the original author's handle, drawn inside the card (A2.4).
     * @param avatar the original author's avatar, or null for the initial.
     */
    fun renderJpeg(
        media: Bitmap,
        rect: NormalizedRect,
        rotationRadians: Float,
        handle: String,
        avatar: Bitmap?,
        @ColorInt dominant: Int?,
    ): ByteArray {
        val out = Bitmap.createBitmap(OUT_WIDTH, OUT_HEIGHT, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val w = OUT_WIDTH.toFloat()
        val h = OUT_HEIGHT.toFloat()

        // 1. The gradient background.
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 0f, 0f, h,
                backgroundTop(dominant), backgroundBottom(dominant),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 0f, w, h, bgPaint)

        val card = RectF(rect.x * w, rect.y * h, (rect.x + rect.w) * w, (rect.y + rect.h) * h)
        val radius = card.width() * 0.04f

        canvas.withRotation(rotationRadians, card.centerX(), card.centerY()) {
            // 2. The card's shadow: black at 30 %, radius and offset as
            // fractions of the canvas width so it scales with the image.
            val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = 0x4D000000
                maskFilter = android.graphics.BlurMaskFilter(w * 0.06f, android.graphics.BlurMaskFilter.Blur.NORMAL)
            }
            val offsetY = w * 0.02f
            drawRoundRect(
                RectF(card.left, card.top + offsetY, card.right, card.bottom + offsetY),
                radius, radius, shadow,
            )

            // 3. The media, aspect-FILLED inside the card and clipped to it.
            val cardClip = save()
            clipPath(android.graphics.Path().apply { addRoundRect(card, radius, radius, android.graphics.Path.Direction.CW) })
            drawBitmap(media, fillSource(media, card), card, Paint(Paint.FILTER_BITMAP_FLAG))

            // 4. A2.4's scrim: black 40 % fading to 0 over the card's top 18 %,
            // so the handle reads on any photo.
            val scrimHeight = card.height() * 0.18f
            val scrim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = LinearGradient(
                    0f, card.top, 0f, card.top + scrimHeight,
                    0x66000000, 0x00000000, Shader.TileMode.CLAMP,
                )
            }
            drawRect(card.left, card.top, card.right, card.top + scrimHeight, scrim)
            // Steps 4 and 5 stay inside the card's clip, so a long handle is cut
            // by the card's edge rather than running onto the background.

            // 5. The header: avatar then @handle, 3 % inset, sized off the card.
            val inset = card.width() * 0.03f
            val avatarSize = card.width() * 0.07f
            val cx = card.left + inset + avatarSize / 2f
            val cy = card.top + inset + avatarSize / 2f
            if (avatar != null) {
                val dst = RectF(cx - avatarSize / 2f, cy - avatarSize / 2f, cx + avatarSize / 2f, cy + avatarSize / 2f)
                val circle = save()
                clipPath(android.graphics.Path().apply { addCircle(cx, cy, avatarSize / 2f, android.graphics.Path.Direction.CW) })
                drawBitmap(avatar, fillSource(avatar, dst), dst, Paint(Paint.FILTER_BITMAP_FLAG))
                restoreToCount(circle)
            } else {
                drawCircle(cx, cy, avatarSize / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE8F0FE.toInt() })
            }

            val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = 0xFFFFFFFF.toInt()
                textSize = card.width() * 0.04f
                // System faces only, as the house rules require.
                typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            }
            val baseline = cy + text.textSize * 0.36f
            drawText("@$handle", cx + avatarSize / 2f + inset * 0.5f, baseline, text)
            restoreToCount(cardClip)
        }

        val bytes = ByteArrayOutputStream()
        out.compress(Bitmap.CompressFormat.JPEG, QUALITY, bytes)
        out.recycle()
        return bytes.toByteArray()
    }

    /**
     * The source rect that makes [bitmap] aspect-fill [dst] — the centre crop.
     * A2.4 says the card aspect-fills, unlike the viewer, which fits: here the
     * card is a fixed 9:16 frame the photo has to cover, not the whole screen.
     */
    private fun fillSource(bitmap: Bitmap, dst: RectF): Rect {
        val scale = max(dst.width() / bitmap.width, dst.height() / bitmap.height)
        val srcW = min(bitmap.width.toFloat(), dst.width() / scale)
        val srcH = min(bitmap.height.toFloat(), dst.height() / scale)
        val left = ((bitmap.width - srcW) / 2f).toInt()
        val top = ((bitmap.height - srcH) / 2f).toInt()
        return Rect(left, top, left + srcW.toInt(), top + srcH.toInt())
    }

    /** `Canvas.withRotation` takes degrees; the wire format is radians. */
    private inline fun Canvas.withRotation(radians: Float, px: Float, py: Float, block: Canvas.() -> Unit) {
        val saved = save()
        val matrix = Matrix().apply { setRotate(radians * 57.29578f, px, py) }
        concat(matrix)
        block()
        restoreToCount(saved)
    }
}
