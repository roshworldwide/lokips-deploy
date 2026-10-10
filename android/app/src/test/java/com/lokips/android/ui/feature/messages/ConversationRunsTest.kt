package com.lokips.android.ui.feature.messages

import com.lokips.android.data.model.Message
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** Same rules as web `Messages.tsx` (`sameRun`, `dayLabel`) — the clients must group a thread alike. */
class ConversationRunsTest {
    private val utc = ZoneOffset.UTC
    /** 2026-10-10 12:00 UTC. */
    private val noon = LocalDate.of(2026, 10, 10).atStartOfDay(utc).toInstant().toEpochMilli() + 12 * 3_600_000L

    private fun msg(id: String, from: String, minsAfter: Long, failed: Boolean = false) =
        Message(id = id, conversationId = "c", senderId = from, body = id, createdAt = noon + minsAfter * 60_000L, sendFailed = failed)

    @Test
    fun `a run is one sender, under five minutes apart, on one day`() {
        assertTrue(sameRun(msg("a", "u1", 0), msg("b", "u1", 4), utc))
        assertFalse(sameRun(msg("a", "u1", 0), msg("b", "u1", 5), utc))
        assertFalse(sameRun(msg("a", "u1", 0), msg("b", "u2", 1), utc))
        assertFalse(sameRun(null, msg("b", "u1", 1), utc))
        // 23:58 → 00:01: a date separator sits between them.
        assertFalse(sameRun(msg("a", "u1", 11 * 60 + 58), msg("b", "u1", 12 * 60 + 1), utc))
    }

    @Test
    fun `run edges mark first and last bubbles, and a failed send ends its run`() {
        val thread = listOf(msg("1", "u1", 0), msg("2", "u1", 1), msg("3", "u1", 2), msg("4", "u2", 3))
        assertEquals(
            listOf(true to false, false to false, false to true, true to true),
            thread.indices.map { runEdges(thread, it, utc) },
        )
        val failed = listOf(msg("1", "me", 0, failed = true), msg("2", "me", 1))
        assertTrue(runEdges(failed, 0, utc).second)
    }

    @Test
    fun `day labels read Today, Yesterday, a weekday this week, else a short date`() {
        val today = LocalDate.of(2026, 10, 10) // a Saturday
        assertEquals("Today", dayLabel(today, today))
        assertEquals("Yesterday", dayLabel(today.minusDays(1), today))
        assertEquals("Monday", dayLabel(today.minusDays(5), today))
        assertEquals("Oct 3", dayLabel(today.minusDays(7), today))
        assertEquals("Dec 31, 2025", dayLabel(LocalDate.of(2025, 12, 31), today))
    }
}
