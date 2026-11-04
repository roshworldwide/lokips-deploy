package com.lokips.android.data.model

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

/** The inbox line for a body-less message (handoff 27 Oct 2026, items 2 A11 and 3 A1): no emoji. */
class MessagePreviewLabelTest {
    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }

    private fun preview(raw: String) = json.decodeFromString<Conversation.Preview>(raw)
    private fun label(raw: String) = preview(raw).label

    @Test fun shared_clip_post_photo_and_note() {
        assertEquals("Sent a clip", label("""{"body":"","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"video"}"""))
        assertEquals("Sent a post", label("""{"body":"","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"image"}"""))
        // Post deleted after sharing: the id survives, the media type doesn't.
        assertEquals("Sent a post", label("""{"body":"","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":null}"""))
        assertEquals("Photo", label("""{"body":"","senderId":"u","createdAt":0,"mediaUrl":"http://x/1.jpg"}"""))
        // The sender's note wins over any synthetic label.
        assertEquals("look", label("""{"body":"look","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"video"}"""))
    }

    @Test fun shared_lines_name_the_author_from_them_and_not_from_me() {
        val clip = """{"body":"","senderId":"them","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"video","shared":{"kind":"clip","authorHandle":"riya","available":true}}"""
        assertEquals("Sent a clip by @riya", preview(clip).line("me"))
        assertEquals("You: Sent a clip", preview(clip.replace("\"them\"", "\"me\"")).line("me"))
        val gone = """{"body":"","senderId":"them","createdAt":0,"sharedPostId":"p","shared":{"kind":"post","available":false}}"""
        assertEquals("Sent a post", preview(gone).line("me"))
    }

    @Test fun v2_types() {
        assertEquals("Voice message (0:12)", label("""{"body":"","senderId":"u","createdAt":0,"type":"voice","voiceDurationSec":12.4}"""))
        assertEquals("File: Physics notes unit 3.pdf", label("""{"body":"","senderId":"u","createdAt":0,"type":"file","fileName":"Physics notes unit 3.pdf"}"""))
        assertEquals("Poll: Which day?", label("""{"body":"","senderId":"u","createdAt":0,"type":"poll","pollQuestion":"Which day?"}"""))
        assertEquals("Mentioned you in their drop", preview("""{"body":"","senderId":"them","createdAt":0,"type":"drop_mention"}""").line("me"))
        assertEquals("You mentioned @riya in your drop", preview("""{"body":"","senderId":"me","createdAt":0,"type":"drop_mention","dropMention":{"mentionedHandle":"riya"}}""").line("me"))
    }

    @Test fun older_server_without_the_new_fields_keeps_a_fallback() {
        assertEquals("Photo", label("""{"body":"","senderId":"u","createdAt":0}"""))
    }

    @Test fun document_is_not_called_a_photo() {
        assertEquals("File: cv.pdf", messagePreviewLabel("", "http://x/cv.pdf", null, false, "cv.pdf"))
    }

    @Test fun a_bad_block_degrades_one_bubble_not_the_thread() {
        val m = json.decodeFromString<Message>(
            """{"id":"m","conversationId":"c","senderId":"u","body":"","createdAt":0,"type":"poll","poll":"not an object"}""",
        )
        assertEquals(null, m.pollBlock)
        val unknown = json.decodeFromString<Message>("""{"id":"m","conversationId":"c","senderId":"u","body":"","createdAt":0,"type":"hologram"}""")
        assertEquals(true, unknown.isUnknownType)
    }
}
