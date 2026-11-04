package com.lokips.android.ui.feature.messages

import com.lokips.android.data.model.ActivityEntry
import com.lokips.android.data.model.ActivityPayload
import com.lokips.android.data.model.MessageListEnvelope
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** "typing…" and "{name} is recording…": what is sent, and what the poll's `activity` list turns into. */
class MessageActivityTest {
    @Test fun recordingOutranksTyping() {
        assertEquals("recording", ownActivity(recording = true, draft = "hello", sinceKeyMs = 0))
        assertEquals("recording", ownActivity(recording = true, draft = "", sinceKeyMs = 60_000))
    }

    @Test fun typingNeedsTextAndARecentKey() {
        assertEquals("typing", ownActivity(recording = false, draft = "hi", sinceKeyMs = 0))
        assertEquals("typing", ownActivity(recording = false, draft = "hi", sinceKeyMs = TYPING_IDLE_MS - 1))
        // Left alone for five seconds: quiet again, even though the field still holds text.
        assertEquals("idle", ownActivity(recording = false, draft = "hi", sinceKeyMs = TYPING_IDLE_MS))
        // Spaces and line breaks are not typing a message.
        assertEquals("idle", ownActivity(recording = false, draft = "  \n ", sinceKeyMs = 0))
        assertEquals("idle", ownActivity(recording = false, draft = "", sinceKeyMs = 0))
    }

    @Test fun beatKeepsTheServersEightSecondMemoryAlive() {
        // messageView.ts forgets a state after 8 s; the heartbeat must come well inside that.
        assertTrue(ACTIVITY_BEAT_MS * 2 < 8_000)
    }

    @Test fun peerStateComesFromTheOtherPersonsEntry() {
        val list = listOf(ActivityEntry("u2", "typing"))
        assertEquals("typing", peerActivity(list, "u2"))
        // Someone else's entry (a group, later) is not this header's person.
        assertNull(peerActivity(list, "u3"))
        // Header not resolved yet: the server never lists the viewer, so any entry is theirs.
        assertEquals("typing", peerActivity(list, null))
        assertNull(peerActivity(emptyList(), "u2"))
    }

    @Test fun peerRecordingOutranksTypingAndUnknownStatesAreIgnored() {
        assertEquals("recording", peerActivity(listOf(ActivityEntry("u2", "typing"), ActivityEntry("u2", "recording")), "u2"))
        assertNull(peerActivity(listOf(ActivityEntry("u2", "dancing")), "u2"))
    }

    @Test fun headerLinesMatchTheSpecCopy() {
        assertEquals("typing…", activityLine("typing", "Riya"))
        assertEquals("Riya is recording…", activityLine("recording", "Riya"))
        assertNull(activityLine(null, "Riya"))
    }

    @Test fun threadResponseCarriesActivityAndOlderServersOmitIt() {
        val json = Json { ignoreUnknownKeys = true }
        val withActivity = json.decodeFromString<MessageListEnvelope>(
            """{"messages":[],"participants":[],"pendingRequest":false,"incomingRequest":false,"activity":[{"userId":"u2","state":"recording"}]}""",
        )
        assertEquals(listOf(ActivityEntry("u2", "recording")), withActivity.activity)
        val without = json.decodeFromString<MessageListEnvelope>("""{"messages":[]}""")
        assertEquals(emptyList<ActivityEntry>(), without.activity)
    }

    @Test fun heartbeatBodyIsJustTheState() {
        assertEquals("""{"state":"typing"}""", Json.encodeToString(ActivityPayload.serializer(), ActivityPayload("typing")))
    }
}
