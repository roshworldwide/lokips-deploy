package com.lokips.android.core.common

import java.util.Locale
import kotlin.math.abs

/**
 * Compact engagement-count formatting — port of iOS `CompactNumber`.
 * 12 → "12", 1230 → "1.2K", 1_500_000 → "1.5M" (drops a trailing ".0").
 */
object CompactNumber {
    fun format(n: Int): String {
        val magnitude = abs(n)
        return when {
            magnitude < 1_000 -> n.toString()
            magnitude < 1_000_000 -> scale(n, 1_000, "K")
            magnitude < 1_000_000_000 -> scale(n, 1_000_000, "M")
            else -> scale(n, 1_000_000_000, "B")
        }
    }

    private fun scale(n: Int, divisor: Int, suffix: String): String {
        val scaled = n.toDouble() / divisor
        return if (scaled % 1.0 == 0.0) "${scaled.toInt()}$suffix"
        else String.format(Locale.US, "%.1f%s", scaled, suffix)
    }
}
