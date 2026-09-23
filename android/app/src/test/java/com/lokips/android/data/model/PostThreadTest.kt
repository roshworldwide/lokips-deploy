package com.lokips.android.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Thread membership, the predicate every timeline filters on. The composer
 * creates a head first and only then chains the rest onto it, so the head may
 * come back with or without a `threadId` of its own — both shapes have to
 * resolve to the same thread and neither may read as a continuation.
 */
class PostThreadTest {

    private fun post(id: String) = Post(
        id = id, userId = "u1", authorName = "A", authorHandle = "a",
        content = "hi", media = emptyList(), hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = 0L,
        likes = 0, reposts = 0, comments = 0, shares = 0, impressions = 0,
    )

    @Test
    fun `a standalone post is in no thread`() {
        val p = post("p1")
        assertNull(p.threadKey)
        assertFalse(p.isThreadContinuation)
    }

    @Test
    fun `a head keys off its own id when the backend leaves threadId unset`() {
        val head = post("head").copy(isThreadHead = true)
        assertEquals("head", head.threadKey)
        assertFalse(head.isThreadContinuation)
    }

    @Test
    fun `a head stamped with its own threadId resolves the same way`() {
        val head = post("head").copy(threadId = "head", isThreadHead = true)
        assertEquals("head", head.threadKey)
        assertFalse(head.isThreadContinuation)
    }

    @Test
    fun `continuations share the head's key and are never listed on their own`() {
        val part2 = post("part2").copy(threadId = "head", parentId = "head")
        val part3 = post("part3").copy(threadId = "head", parentId = "part2")
        assertEquals("head", part2.threadKey)
        assertEquals("head", part3.threadKey)
        assertTrue(part2.isThreadContinuation)
        assertTrue(part3.isThreadContinuation)
    }
}
