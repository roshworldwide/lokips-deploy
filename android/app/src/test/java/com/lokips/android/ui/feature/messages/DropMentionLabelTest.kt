package com.lokips.android.ui.feature.messages

import com.lokips.android.data.model.Message
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Item 3, A2.3 / A4. The two sides of this label read differently and are easy
 * to get backwards — the author sees whom *they* named, the recipient sees that
 * *they* were named — so it is a pure function with its own test rather than an
 * `if` buried in a composable.
 */
class DropMentionLabelTest {

    private fun block(mentioned: String = "riya", event: String? = null) =
        Message.DropMentionBlock(
            dropId = "drp_51a",
            authorHandle = "baputempacc1",
            mentionedHandle = mentioned,
            eventName = event,
            eventId = if (event != null) "ev_1" else null,
        )

    @Test
    fun `the recipient reads that they were mentioned`() {
        assertEquals("Mentioned you in their drop", dropMentionLabel(block(), isMine = false))
    }

    @Test
    fun `the author reads whom they mentioned`() {
        assertEquals("You mentioned @riya in your drop", dropMentionLabel(block(), isMine = true))
    }

    @Test
    fun `an event drop names the event, for the recipient`() {
        assertEquals(
            "Mentioned you in their drop in Diwali at ours",
            dropMentionLabel(block(event = "Diwali at ours"), isMine = false),
        )
    }

    @Test
    fun `the author's line does not name the event`() {
        // A4 gives the author one wording only, event or not.
        assertEquals(
            "You mentioned @riya in your drop",
            dropMentionLabel(block(event = "Diwali at ours"), isMine = true),
        )
    }

    @Test
    fun `a blank event name is not an event`() {
        // The server sends `eventName: null` for an account drop, but a blank
        // string would otherwise render "in their drop in ".
        assertEquals(
            "Mentioned you in their drop",
            dropMentionLabel(block(event = "   "), isMine = false),
        )
    }

    @Test
    fun `no emoji anywhere`() {
        // House rule: the five reaction emoji are the only ones in the UI.
        val labels = listOf(
            dropMentionLabel(block(), isMine = false),
            dropMentionLabel(block(), isMine = true),
            dropMentionLabel(block(event = "Holi"), isMine = false),
        )
        labels.forEach { label ->
            label.forEach { ch ->
                val type = Character.getType(ch).toByte()
                assert(type != Character.OTHER_SYMBOL && type != Character.SURROGATE) {
                    "unexpected symbol in \"$label\""
                }
            }
        }
    }
}
