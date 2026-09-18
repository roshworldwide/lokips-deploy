package com.lokips.android.core.common

import java.util.Locale
import kotlin.math.abs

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
