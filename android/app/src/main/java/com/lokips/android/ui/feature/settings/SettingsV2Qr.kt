package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.floor

/**
 * The two-step QR code (A6.5) comes from the server as `qrModules`: a square grid, one
 * string per row of `'0'` and `'1'`, no quiet zone. Drawing it here needs no QR library.
 */
internal object QrGrid {
    /** Version 40, the largest QR code there is: 177 modules a side. A longer grid is not one. */
    private const val MAX_SIDE = 177

    /** Modules of white around the code. A scanner needs them (the QR spec asks for four). */
    const val QUIET_ZONE = 4

    /** The grid as rows of dark (true) and light modules, or null when [rows] is not a square of 0s and 1s. */
    fun parse(rows: List<String>?): List<BooleanArray>? {
        if (rows.isNullOrEmpty() || rows.size > MAX_SIDE) return null
        val side = rows.size
        if (rows.any { it.length != side || it.any { ch -> ch != '0' && ch != '1' } }) return null
        return rows.map { row -> BooleanArray(side) { row[it] == '1' } }
    }
}

/**
 * Black modules on white, always, even in dark mode: scanners read dark on light, and
 * the white square carries the quiet zone. Whole pixels per module so no hairline gaps show.
 */
@Composable
internal fun QrCode(modules: List<BooleanArray>, size: Dp = 200.dp, modifier: Modifier = Modifier) {
    val side = modules.size
    Canvas(
        modifier
            .size(size)
            .semantics { contentDescription = "QR code for your authenticator app" },
    ) {
        val cells = side + 2 * QrGrid.QUIET_ZONE
        val cell = floor(minOf(this.size.width, this.size.height) / cells).coerceAtLeast(1f)
        val span = cell * cells
        val left = (this.size.width - span) / 2f
        val top = (this.size.height - span) / 2f
        drawRect(Color.White, topLeft = Offset(left, top), size = Size(span, span))
        for (y in 0 until side) {
            var x = 0
            while (x < side) {
                if (!modules[y][x]) {
                    x++
                    continue
                }
                // One rectangle per run of dark modules, not one per module.
                val start = x
                while (x < side && modules[y][x]) x++
                drawRect(
                    Color.Black,
                    topLeft = Offset(left + (QrGrid.QUIET_ZONE + start) * cell, top + (QrGrid.QUIET_ZONE + y) * cell),
                    size = Size((x - start) * cell, cell),
                )
            }
        }
    }
}
