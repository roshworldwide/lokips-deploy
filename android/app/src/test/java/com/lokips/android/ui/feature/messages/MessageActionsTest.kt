package com.lokips.android.ui.feature.messages

import androidx.compose.ui.geometry.Rect
import com.lokips.android.data.model.Message
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Item 4: the overlay's layout (A3), the reaction pick (A4) and the poll vote (item 2, A9). */
class MessageActionsTest {
    // A 1080 × 2000 screen with 100 px system bars top and bottom; 12/8 px edge and gap.
    private fun layout(bubble: Rect, isMine: Boolean, bar: Int = 150) = layoutActions(
        bubble = bubble, isMine = isMine,
        barWidth = 600, barHeight = bar, menuWidth = 700, menuHeight = 400,
        screenWidth = 1080, safeTop = 100, safeBottom = 1900, edge = 12, gap = 8,
    )

    @Test fun `mid-screen stack sits on the message, lined up with its side`() {
        val mine = layout(Rect(500f, 900f, 1000f, 1000f), isMine = true)
        assertEquals(900 - 158, mine.barY)
        assertEquals(900, mine.bubbleY)
        assertEquals(1008, mine.menuY)
        assertEquals(1000 - 600, mine.barX)
        assertEquals(1000 - 700, mine.menuX)

        val theirs = layout(Rect(60f, 900f, 500f, 1000f), isMine = false)
        assertEquals(60, theirs.barX)
        assertEquals(60, theirs.menuX)
    }

    @Test fun `near the top or bottom the whole stack shifts to fit`() {
        val top = layout(Rect(60f, 120f, 500f, 220f), isMine = false)
        assertEquals(112, top.barY)
        assertEquals(112 + 158, top.bubbleY)

        val bottom = layout(Rect(60f, 1800f, 500f, 1900f), isMine = false)
        assertEquals(1900 - 12, bottom.menuY + 400)
    }

    @Test fun `a message taller than the room left is cut`() {
        val tall = layout(Rect(60f, 0f, 500f, 3000f), isMine = false)
        assertEquals(1800 - 24 - (158 + 8 + 400), tall.bubbleHeight)
        assertEquals(112, tall.barY)
    }

    @Test fun `no bar means the message heads the stack and menus stay 12 in from the edge`() {
        val l = layout(Rect(900f, 900f, 1070f, 1000f), isMine = true, bar = 0)
        assertEquals(900, l.barY)
        assertEquals(900, l.bubbleY)
        assertEquals(1080 - 12 - 700, l.menuX)
    }

    @Test fun `one reaction per person, picking yours again removes it`() {
        val start = listOf(Message.ReactionSummary("👍", 2, mine = true), Message.ReactionSummary("😂", 1, mine = false))
        val swapped = start.afterPick("😂")
        assertEquals(listOf(Message.ReactionSummary("😂", 2, true), Message.ReactionSummary("👍", 1, false)), swapped)
        assertEquals(listOf(Message.ReactionSummary("👍", 1, false), Message.ReactionSummary("😂", 1, false)), start.afterPick("👍"))
        // The server drops the variation selector from the heart; it's still the same reaction.
        assertTrue(listOf(Message.ReactionSummary("❤", 1, true)).afterPick("❤️").isEmpty())
    }

    @Test fun `a single-answer vote moves, a multiple-answer vote adds`() {
        val poll = Message.PollBlock(
            id = "p", question = "q", multiple = false, totalVoters = 1,
            options = listOf(Message.PollBlock.Option("a", "A", votes = 1, mine = true), Message.PollBlock.Option("b", "B")),
        )
        assertEquals(listOf("b"), poll.choiceAfterTap("b"))
        assertEquals(emptyList<String>(), poll.choiceAfterTap("a"))
        assertEquals(listOf("a", "b"), poll.copy(multiple = true).choiceAfterTap("b"))
        val moved = poll.withChoice(listOf("b"))
        assertEquals(1, moved.totalVoters)
        assertEquals(listOf(0, 1), moved.options.map { it.votes })
        assertEquals(0, poll.withChoice(emptyList()).totalVoters)
    }

    @Test fun `create poll needs a question and two different options`() {
        assertTrue(pollReady("Day?", listOf("Sat", "Sun", "")))
        assertEquals(false, pollReady("", listOf("Sat", "Sun")))
        assertEquals(false, pollReady("Day?", listOf("Sat", " sat ", "")))
        assertEquals(setOf(1), duplicateRows(listOf("Sat", " SAT", "", "")))
    }

    @Test fun `voice levels map to 0-100 and reduce to 64 bars`() {
        assertEquals(100, levelOf(32767))
        assertEquals(0, levelOf(0))
        assertEquals(64, waveformBars(List(10) { it * 10 }).size)
        assertEquals(List(64) { 0 }, waveformBars(emptyList()))
        // Each bar is the loudest of its slice.
        assertEquals(listOf(9, 19), waveformBars(List(20) { it }, n = 2))
    }
}
