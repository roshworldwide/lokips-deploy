package com.lokips.android.core.navigation

import com.lokips.android.data.model.MediaDimensions
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * What a post card's Share opens (Blank 67 B6 / P-c): the Send screen for a
 * post with media — "Send video" for any clip, legacy ones included, "Send
 * post" for a photo — and nothing (the OS share sheet) for a text-only post.
 */
class SendPostRouteTest {

    private fun post(
        media: List<String>,
        type: PostMediaType? = null,
        meta: List<MediaDimensions?> = emptyList(),
    ) = Post(
        id = "p1", userId = "u1", authorName = "Maya", authorHandle = "maya.codes", authorAvatar = "https://cdn.x/a.jpg",
        content = "hello", media = media, mediaType = type, mediaMeta = meta, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = 0, reposts = 0, comments = 0, shares = 0, impressions = 0,
    )

    @Test
    fun `a text-only post has no Send screen - it keeps the share sheet`() {
        assertNull(sendPostRoute(post(emptyList())))
    }

    @Test
    fun `a photo post opens Send post with the photo and its author`() {
        val route = sendPostRoute(post(listOf("https://cdn.x/p.jpg"), PostMediaType.IMAGE))!!
        assertFalse(route.isVideo)
        assertNull(route.videoUrl)
        assertEquals("https://cdn.x/p.jpg", route.mediaUrl)
        assertEquals("maya.codes", route.authorHandle)
        assertEquals("https://cdn.x/a.jpg", route.authorAvatarUrl)
        assertEquals("p1", route.postId)
    }

    @Test
    fun `a clip opens Send video with the clip to play - a legacy one too`() {
        val typed = sendPostRoute(post(listOf("https://cdn.x/c.mp4"), PostMediaType.VIDEO))!!
        assertTrue(typed.isVideo)
        assertEquals("https://cdn.x/c.mp4", typed.videoUrl)

        // From before media_type existed: a video by its file alone.
        val legacy = sendPostRoute(post(listOf("https://cdn.x/old.MOV?sig=1")))!!
        assertTrue(legacy.isVideo)
        assertEquals("https://cdn.x/old.MOV?sig=1", legacy.videoUrl)
    }

    @Test
    fun `the media's size rides along when the server knows it`() {
        val known = sendPostRoute(post(listOf("https://cdn.x/p.jpg"), PostMediaType.IMAGE, listOf(MediaDimensions(1080, 1350))))!!
        assertEquals(1080, known.mediaWidth)
        assertEquals(1350, known.mediaHeight)

        // Unknown or partial: left to the screen to measure.
        val partial = sendPostRoute(post(listOf("https://cdn.x/p.jpg"), PostMediaType.IMAGE, listOf(MediaDimensions(width = 1080))))!!
        assertNull(partial.mediaWidth)
        assertNull(sendPostRoute(post(listOf("https://cdn.x/p.jpg"), PostMediaType.IMAGE, listOf(null)))!!.mediaHeight)
    }
}
