package com.lokips.android.core.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The chat list's date column has a fixed width, so its text must stay short (client report: "the date spacing is weird"). */
class RelativeTimeTest {
    private val hour = 3_600_000L
    private val day = 24 * hour

    @Test
    fun `inside a week the date is the app's usual short form`() {
        val now = System.currentTimeMillis()
        assertEquals("now", RelativeTime.inbox(now))
        assertEquals("5m", RelativeTime.inbox(now - 5 * 60_000L))
        assertEquals("3h", RelativeTime.inbox(now - 3 * hour))
        assertEquals("2d", RelativeTime.inbox(now - 2 * day))
    }

    @Test
    fun `older than a week it is a short date, never month day and year`() {
        val now = System.currentTimeMillis()
        for (ago in listOf(8 * day, 40 * day, 400 * day, 3_000 * day)) {
            val text = RelativeTime.inbox(now - ago)
            assertTrue("\"$text\" is too wide for the date column", text.length <= 11)
            assertTrue("\"$text\" should be numeric, not \"Oct 31, 2025\"", text.none { it == ',' })
        }
    }
}
