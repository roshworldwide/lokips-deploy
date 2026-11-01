package com.lokips.android.data.model

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Item 3, A2.3 / C2. The point of keeping `dropMention` as a raw [JsonElement]
 * is that a shape this build cannot read degrades to the server's
 * `fallbackText` — one plain bubble — instead of failing the whole thread. These
 * tests pin that, because it is invisible until a server change breaks it.
 */
class DropMentionBlockTest {

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }

    private fun message(block: String?, type: String = "drop_mention"): Message =
        json.decodeFromString(
            """
            {
              "id": "msg_88", "conversationId": "cnv_19ab", "senderId": "usr_3",
              "body": "", "createdAt": 1761000000000, "type": "$type",
              "fallbackText": "Mentioned you in their drop. Update Lokips to see it."
              ${if (block != null) ""","dropMention": $block""" else ""}
            }
            """.trimIndent(),
        )

    @Test
    fun `decodes the full block from C2`() {
        val m = message(
            """
            {
              "dropId": "drp_51a", "authorId": "usr_3", "authorHandle": "baputempacc1",
              "mentionedUserId": "usr_9", "mentionedHandle": "riya",
              "eventId": null, "eventName": null,
              "kind": "photo", "thumbnailUrl": "https://example.test/t.jpg",
              "available": true, "canReshare": true
            }
            """.trimIndent(),
        )
        val b = m.dropMentionBlock!!
        assertEquals("drp_51a", b.dropId)
        assertEquals("baputempacc1", b.authorHandle)
        assertEquals("riya", b.mentionedHandle)
        assertEquals("photo", b.kind)
        assertTrue(b.available)
        assertTrue(b.canReshare)
        assertNull(b.eventName)
    }

    @Test
    fun `an event drop carries its event`() {
        val m = message("""{"dropId":"d","eventId":"ev_1","eventName":"Diwali at ours"}""")
        assertEquals("ev_1", m.dropMentionBlock!!.eventId)
        assertEquals("Diwali at ours", m.dropMentionBlock!!.eventName)
    }

    @Test
    fun `unknown keys do not fail the block`() {
        // A server that adds a field must not cost this build the card.
        val m = message("""{"dropId":"d","somethingNew":{"nested":true},"kind":"video"}""")
        assertEquals("d", m.dropMentionBlock!!.dropId)
        assertEquals("video", m.dropMentionBlock!!.kind)
    }

    @Test
    fun `a block of the wrong shape degrades to null, not an exception`() {
        // This is the contract: the thread survives, the bubble falls back to
        // fallbackText. An array where an object belongs is the realistic case.
        val m = message("""["not", "an", "object"]""")
        assertNull(m.dropMentionBlock)
        assertEquals("Mentioned you in their drop. Update Lokips to see it.", m.fallbackText)
    }

    @Test
    fun `a missing block is null`() {
        assertNull(message(block = null).dropMentionBlock)
    }

    @Test
    fun `an absent available reads as true`() {
        // The server only sends `available: false`; absent must not read as
        // "gone", or every live drop would show the unavailable state.
        assertTrue(message("""{"dropId":"d"}""").dropMentionBlock!!.available)
    }

    @Test
    fun `an absent canReshare reads as false`() {
        // The opposite default, and deliberately so: offering "Add to your drop"
        // when the server did not say it is allowed would fail on upload.
        assertFalse(message("""{"dropId":"d"}""").dropMentionBlock!!.canReshare)
    }

    @Test
    fun `drop_mention is a known type so it never shows the update line`() {
        assertFalse(message("""{"dropId":"d"}""").isUnknownType)
        assertTrue(message("""{"dropId":"d"}""", type = "something_newer").isUnknownType)
    }
}
