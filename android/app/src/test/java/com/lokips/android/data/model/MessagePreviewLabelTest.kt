package com.lokips.android.data.model

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

/** The inbox line for a body-less message — a shared clip used to read "📷 Photo". */
class MessagePreviewLabelTest {
    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }

    private fun preview(raw: String) = json.decodeFromString<Conversation.Preview>(raw).label

    @Test fun shared_clip_post_photo_and_note() {
        assertEquals("📹 Shared a clip", preview("""{"body":"","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"video"}"""))
        assertEquals("Shared a post", preview("""{"body":"","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"image"}"""))
        // Post deleted after sharing: the id survives, the media type doesn't.
        assertEquals("Shared a post", preview("""{"body":"","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":null}"""))
        assertEquals("📷 Photo", preview("""{"body":"","senderId":"u","createdAt":0,"mediaUrl":"http://x/1.jpg"}"""))
        // The sender's note wins over any synthetic label.
        assertEquals("look", preview("""{"body":"look","senderId":"u","createdAt":0,"sharedPostId":"p","sharedPostMediaType":"video"}"""))
    }

    @Test fun older_server_without_the_new_fields_keeps_the_old_fallback() {
        assertEquals("📷 Photo", preview("""{"body":"","senderId":"u","createdAt":0}"""))
    }

    @Test fun document_is_not_called_a_photo() {
        assertEquals("📎 cv.pdf", messagePreviewLabel("", "http://x/cv.pdf", null, false, "cv.pdf"))
    }
}
