package com.lokips.android.core.common

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

object RelativeTime {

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

    fun absolute(unixMs: Long): String {
        val date = zoned(unixMs)
        val pattern = if (date.year == zoned(System.currentTimeMillis()).year) "MMM d" else "MMM d, yyyy"
        return DateTimeFormatter.ofPattern(pattern, Locale.US).format(date)
    }

    fun fullDateTime(unixMs: Long): String =
        DateTimeFormatter.ofPattern("h:mm a '·' MMM d, yyyy", Locale.US).format(zoned(unixMs))

    private fun zoned(unixMs: Long): ZonedDateTime =
        Instant.ofEpochMilli(unixMs).atZone(ZoneId.systemDefault())
}
