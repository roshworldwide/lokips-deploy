package com.lokips.android.core.common

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Relative-time + date formatting for feed timestamps — port of iOS `RelativeTime`.
 * Backend sends Unix-ms. (java.time is available on minSdk 24 via desugaring.)
 */
object RelativeTime {

    /** `…` → "now" / "5m" / "3h" / "2d", or a compact date when older than a week. */
    fun short(unixMs: Long): String {
        val seconds = (System.currentTimeMillis() - unixMs) / 1000.0
        return when {
            seconds < 60 -> "now"
            seconds < 3_600 -> "${(seconds / 60).toInt()}m"
            seconds < 86_400 -> "${(seconds / 3_600).toInt()}h"
            seconds < 604_800 -> "${(seconds / 86_400).toInt()}d"
            else -> absolute(unixMs)
        }
    }

    /**
     * The chat list's date column: [short] for the first week, then the phone's own
     * short date ("10/31/25", "31/10/2025"). Never "Oct 31, 2025", which is wide
     * enough to push a row's layout around; the column has a fixed width.
     */
    fun inbox(unixMs: Long): String =
        if (System.currentTimeMillis() - unixMs < 604_800_000L) short(unixMs)
        else java.text.DateFormat.getDateInstance(java.text.DateFormat.SHORT).format(java.util.Date(unixMs))

    /** "May 14" (adds ", yyyy" when not the current year). */
    fun absolute(unixMs: Long): String {
        val date = zoned(unixMs)
        val pattern = if (date.year == zoned(System.currentTimeMillis()).year) "MMM d" else "MMM d, yyyy"
        return DateTimeFormatter.ofPattern(pattern, Locale.US).format(date)
    }

    /** "Aug 26" — month abbreviation + 2-digit year, used for join dates. */
    fun monthYear(unixMs: Long): String =
        DateTimeFormatter.ofPattern("MMM yy", Locale.US).format(zoned(unixMs))

    /** "3:49 PM · May 14, 2026" — matches the web post-detail header. */
    fun fullDateTime(unixMs: Long): String =
        DateTimeFormatter.ofPattern("h:mm a '·' MMM d, yyyy", Locale.US).format(zoned(unixMs))

    private fun zoned(unixMs: Long): ZonedDateTime =
        Instant.ofEpochMilli(unixMs).atZone(ZoneId.systemDefault())
}
