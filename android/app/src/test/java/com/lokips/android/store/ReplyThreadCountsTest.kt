package com.lokips.android.store

import com.lokips.android.core.network.Page
import com.lokips.android.data.model.Reply
import com.lokips.android.data.repository.ReplyRepository
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The client's reply-count rule (2026-08-16, issue 9): a reply counts its WHOLE
 * thread, exactly like the post does. The fixture is the conversation from the
 * report — A's post, B replies, C replies to B, D replies to C — plus a second
 * leaf E under B, so B's answer (3) can't be confused with its direct-child
 * count (2) or with any single level.
 */
class ReplyThreadCountsTest {

    private fun reply(id: String, parent: String?, repliesCount: Int) = Reply(
        id = id, postId = "p1", parentReplyId = parent, userId = "u-$id",
        authorName = id.uppercase(), authorHandle = id, authorAvatar = null,
        content = "…", mentionedUsers = emptyList(),
        timestamp = "", createdAt = 0L,
        likes = 0, reposts = 0, repliesCount = repliesCount,
    )

    private val b = reply("b", null, repliesCount = 2)   // direct children: c, e
    private val c = reply("c", "b", repliesCount = 1)    // direct child: d
    private val d = reply("d", "c", repliesCount = 0)
    private val e = reply("e", "b", repliesCount = 0)

    private fun store(repo: ReplyRepository, scheduler: kotlinx.coroutines.test.TestCoroutineScheduler) =
        ReplyThreadCounts(
            replyRepository = repo,
            sessionManager = mockk<SessionManager>().also {
                every { it.phase } returns MutableStateFlow(AuthPhase.SignedOut)
            },
            scope = CoroutineScope(UnconfinedTestDispatcher(scheduler)),
        )

    private fun threadRepo(): ReplyRepository = mockk<ReplyRepository>().apply {
        coEvery { replies("p1", any(), any(), "b") } returns Page(listOf(c, e), null)
        coEvery { replies("p1", any(), any(), "c") } returns Page(listOf(d), null)
    }

    @Test
    fun `a reply counts every descendant, not just its direct children`() = runTest {
        val counts = store(threadRepo(), testScheduler)

        counts.resolve("p1", b)
        advanceUntilIdle()

        // B's own thread is C + D + E — D's reply to C reaches B, which is the
        // whole point of the report.
        assertEquals(3, counts.totals.value["b"])
        assertEquals(1, counts.totals.value["c"])
        // Nodes met on the way down are cached too, so opening C's thread is free.
        assertEquals(0, counts.totals.value["d"])
        assertEquals(0, counts.totals.value["e"])
    }

    @Test
    fun `a leaf resolves to zero without touching the network`() = runTest {
        // No stubs at all: a strict mock would throw if a request were made.
        val counts = store(mockk(), testScheduler)

        counts.resolve("p1", d)
        advanceUntilIdle()

        assertEquals(0, counts.totals.value["d"])
    }

    @Test
    fun `an optimistic reply moves every ancestor's total`() = runTest {
        val counts = store(threadRepo(), testScheduler)
        counts.resolve("p1", b)
        advanceUntilIdle()

        // D replies to C: C and B both gain one.
        counts.bump(setOf("c", "b"), +1)
        advanceUntilIdle()

        assertEquals(4, counts.totals.value["b"])
        assertEquals(2, counts.totals.value["c"])
    }

    @Test
    fun `a total never goes negative`() = runTest {
        val counts = store(threadRepo(), testScheduler)
        counts.resolve("p1", b)
        advanceUntilIdle()

        counts.bump(setOf("e"), -5)
        advanceUntilIdle()

        assertEquals(0, counts.totals.value["e"])
    }

    @Test
    fun `invalidate drops the total so the next resolve re-walks`() = runTest {
        val repo = threadRepo()
        val counts = store(repo, testScheduler)
        counts.resolve("p1", b)
        advanceUntilIdle()
        assertEquals(3, counts.totals.value["b"])

        counts.invalidate(listOf("b"))
        advanceUntilIdle()
        assertNull(counts.totals.value["b"])

        // The thread grew by one while it was invalidated; re-resolving picks
        // that up instead of replaying the cached 3.
        val f = reply("f", "b", repliesCount = 0)
        coEvery { repo.replies("p1", any(), any(), "b") } returns Page(listOf(c, e, f), null)
        counts.resolve("p1", b)
        advanceUntilIdle()
        assertEquals(4, counts.totals.value["b"])
    }
}
