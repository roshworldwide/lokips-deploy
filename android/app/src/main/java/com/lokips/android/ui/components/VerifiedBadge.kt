package com.lokips.android.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * The Lokips verified seal (handoff 27 Oct 2026, "Lokips_Verified_Badge", A2):
 * a 10-point rounded star with a white check. Drawn as a shape, never a text
 * character, so it can't be typed into a name or copied with one — display
 * names refuse tick-like symbols server-side for the same reason. Same
 * numbers as iOS and web. It replaced a generic blue circle + Material check
 * (blue, or amber for companies — the seal is one colour for everyone).
 */
object LokipsSeal {
    fun path(side: Float, points: Int = 10, innerRatio: Float = 0.87f, cornerCut: Float = 0.5f): Path {
        val c = side / 2f
        val outer = side / 2f
        val inner = outer * innerRatio
        val count = points * 2
        val vx = FloatArray(count)
        val vy = FloatArray(count)
        for (i in 0 until count) {
            val r = if (i % 2 == 0) outer else inner
            val a = (-PI / 2 + PI * i / points).toFloat()
            vx[i] = c + r * cos(a)
            vy[i] = c + r * sin(a)
        }
        // Every corner is a quadratic from the incoming edge's midpoint to the
        // outgoing one's, with the point itself as the control point.
        fun lx(a: Int, b: Int) = vx[a] + (vx[b] - vx[a]) * cornerCut
        fun ly(a: Int, b: Int) = vy[a] + (vy[b] - vy[a]) * cornerCut
        return Path().apply {
            moveTo(lx(0, count - 1), ly(0, count - 1))
            for (i in 0 until count) {
                val n = (i + 1) % count
                quadraticTo(vx[i], vy[i], lx(i, n), ly(i, n))
            }
            close()
        }
    }

    fun check(side: Float): Path {
        val k = side / 24f
        return Path().apply {
            moveTo(7.5f * k, 12.4f * k)
            lineTo(10.6f * k, 15.4f * k)
            lineTo(16.5f * k, 9.2f * k)
        }
    }
}

/** Seal blue — flat, on every background including dark mode and the profile banner. */
val LokipsSealBlue = Color(0xFF1565F0)

@Composable
fun VerifiedBadge(size: Dp = 14.dp, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(size)
            .semantics { contentDescription = "Verified"; role = Role.Image }
            .drawWithCache {
                val side = min(this.size.width, this.size.height)
                val seal = LokipsSeal.path(side)
                val check = LokipsSeal.check(side)
                val stroke = Stroke(width = side * 0.1f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                onDrawBehind {
                    drawPath(seal, LokipsSealBlue)
                    drawPath(check, Color.White, style = stroke)
                }
            },
    )
}
