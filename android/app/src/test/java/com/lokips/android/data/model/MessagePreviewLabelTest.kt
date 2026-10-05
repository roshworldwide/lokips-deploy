package com.lokips.android.data.model

import com.lokips.android.core.common.MediaKind
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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
        // The inbox now carries the file name (Blank 67), so a document row is named too.
        assertEquals(
            "📎 cv.pdf",
            preview("""{"body":"","senderId":"u","createdAt":0,"mediaUrl":"http://x/cv.pdf","documentName":"cv.pdf"}"""),
        )
    }

    @Test fun a_message_deleted_for_everyone_says_so_in_the_inbox_and_the_thread() {
        // The server blanks body/media/share on a tombstone — this used to fall
        // through to "📷 Photo".
        assertEquals(
            "This message was deleted",
            preview("""{"body":"","senderId":"u","createdAt":0,"deletedForEveryone":true,"mediaUrl":null,"sharedPostId":null}"""),
        )
        val tombstone = Message(id = "m", conversationId = "c", senderId = "u", body = "", createdAt = 0, deletedForEveryone = true)
        assertEquals("This message was deleted", tombstone.preview)
    }

    @Test fun a_legacy_clip_without_a_media_type_is_still_a_clip() {
        val legacy = Message.SharedPost(id = "p", media = listOf("https://cdn.x/clip.MP4?sig=abc"), mediaType = null)
        assertTrue(legacy.isVideo)
        val shared = Message(id = "m", conversationId = "c", senderId = "u", body = "", createdAt = 0, sharedPostId = "p", sharedPost = legacy)
        assertEquals("📹 Shared a clip", shared.preview)
        // A stored "image" is never overridden by the file name.
        assertFalse(Message.SharedPost(id = "p", media = listOf("https://cdn.x/a.mp4"), mediaType = "image").isVideo)
        assertFalse(Message.SharedPost(id = "p", media = listOf("https://cdn.x/a.jpg"), mediaType = null).isVideo)
    }

    @Test fun the_video_rule_ignores_query_and_fragment_but_not_the_path() {
        assertTrue(MediaKind.looksLikeVideo("https://x/a.mov#t=3"))
        assertTrue(MediaKind.looksLikeVideo("https://x/a.webm"))
        assertTrue(MediaKind.looksLikeVideo("https://x/a.m4v?x=1"))
        assertFalse(MediaKind.looksLikeVideo("https://x/a.mp4/poster.jpg"))
        // A video name in the query isn't the file: the path decides.
        assertFalse(MediaKind.looksLikeVideo("https://x/photo.jpg?src=clip.mp4"))
        assertFalse(MediaKind.looksLikeVideo("https://x/photo.jpg#clip.mov"))
        assertFalse(MediaKind.looksLikeVideo(null))
        assertTrue(MediaKind.isVideo("video", "https://x/a.jpg"))
        assertTrue(MediaKind.isVideo(null, "https://x/a.avi"))
        assertFalse(MediaKind.isVideo("image", "https://x/a.avi"))
    }

    @Test fun shared_post_media_meta_decodes_leniently() {
        val raw = """{"id":"p","media":["a.jpg","b.jpg","c.jpg"],"mediaType":"image","mediaMeta":[{"width":1080,"height":1350},null,{"width":0}]}"""
        val post = json.decodeFromString<Message.SharedPost>(raw)
        assertEquals(1080, post.firstMediaSize?.width)
        assertEquals(1350, post.firstMediaSize?.height)
        assertNull(post.mediaMeta[1])
        assertFalse(post.mediaMeta[2]!!.isKnown)
        // Older server: no mediaMeta at all.
        assertNull(json.decodeFromString<Message.SharedPost>("""{"id":"p","media":["a.jpg"]}""").firstMediaSize)
    }
}
