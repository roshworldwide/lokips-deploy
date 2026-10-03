package com.lokips.android.store

import com.lokips.android.core.common.Haptics
import com.lokips.android.core.network.Page
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Exercises the single-source-of-truth cache reducer — mirror of iOS FeedStore. */
class FeedStoreReducerTest {
    private object NoopHaptics : Haptics {
        override fun lightTap() {}
    }

    private fun post(id: String, liked: Boolean = false, likes: Int = 0) = Post(
        id = id, userId = "u", authorName = "A", authorHandle = "a", content = "hi",
        media = emptyList(), hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = likes, reposts = 0, comments = 0,
        shares = 0, impressions = 0, isLiked = liked,
    )

    /**
     * `refresh` deliberately reorders each page inside FeedShuffle's windows, so
     * the exact sequence is per-device by design — asserting a fixed order made
     * this test fail on roughly half of all runs. What refresh actually promises
     * is that the page arrives whole: every id listed, none lost or duplicated,
     * each post in the cache, cursor carried through.
     */
    @Test fun refresh_populates_cache_with_the_whole_page() = runTest {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p1"), post("p2")), "cur")
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.refresh(FeedKind.FOR_YOU)

        val ids = store.tab(FeedKind.FOR_YOU).value.postIds
        assertEquals(listOf("p1", "p2"), ids.sorted())
        assertEquals("p1", store.post("p1")?.id)
        assertEquals("p2", store.post("p2")?.id)
        assertEquals("cur", store.tab(FeedKind.FOR_YOU).value.nextCursor)
    }

    @Test fun toggle_like_is_optimistic_and_calls_repo() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p1", likes = 3)), null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))
        store.refresh(FeedKind.FOR_YOU)

        store.toggleLike("p1")

        assertTrue(store.post("p1")!!.isLiked)
        assertEquals(4, store.post("p1")!!.likes)
        coVerify { repo.like("p1") }
    }

    /**
     * A thread is stored as ordinary chained posts, so the feed endpoint returns
     * every part. Listing them all turned one thread into several unrelated rows
     * (client 2026-08-16, issue 4) — the timeline takes the head only, while the
     * continuations stay cached for the post page to unroll.
     */
    @Test fun thread_continuations_are_cached_but_not_listed_in_the_timeline() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.feed(any(), null, any()) } returns Page(
            listOf(
                post("head").copy(threadId = "head", isThreadHead = true),
                post("part2").copy(threadId = "head", parentId = "head"),
                post("part3").copy(threadId = "head", parentId = "part2"),
                post("standalone"),
            ),
            null,
        )
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.refresh(FeedKind.FOR_YOU)

        assertEquals(
            setOf("head", "standalone"),
            store.tab(FeedKind.FOR_YOU).value.postIds.toSet(),
        )
        // Still in the SSOT — PostDetail reads them from here to show the thread.
        assertEquals("part2", store.post("part2")?.id)
        assertEquals("part3", store.post("part3")?.id)
    }

    /**
     * The "N new posts" pill counts from the batch's `servedAt`, and its tap
     * refreshes with `since` = that value: the server puts the new posts first
     * (newest first), so For You must keep the server's order, not shuffle it.
     */
    @Test fun refresh_keeps_served_at_and_passes_since() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returns Page(listOf(post("old")), null, servedAt = 1_000L)
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, 1_000L) } returns
            Page(listOf(post("new2"), post("new1"), post("old")), null, servedAt = 2_000L)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        assertTrue(store.refresh(FeedKind.FOR_YOU))
        assertEquals(1_000L, store.tab(FeedKind.FOR_YOU).value.servedAt)

        assertTrue(store.refresh(FeedKind.FOR_YOU, since = 1_000L))
        val tab = store.tab(FeedKind.FOR_YOU).value
        assertEquals(listOf("new2", "new1", "old"), tab.postIds)
        assertEquals(2_000L, tab.servedAt)
        coVerify(exactly = 1) { repo.feed(FeedKind.FOR_YOU, null, 20, null, 1_000L) }
    }

    /** The reopen refresh keeps the spinner up for its minimum even when the network is instant. */
    @Test fun refresh_holds_the_old_batch_and_spinner_for_the_minimum_time() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returnsMany listOf(
            Page(listOf(post("a")), null, servedAt = 1L),
            Page(listOf(post("b")), null, servedAt = 2L),
        )
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))
        store.refresh(FeedKind.FOR_YOU)

        val job = launch { store.refresh(FeedKind.FOR_YOU, minVisibleMs = 800) }
        runCurrent()
        assertTrue(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        advanceTimeBy(799)
        runCurrent()
        assertTrue(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        assertEquals(listOf("a"), store.tab(FeedKind.FOR_YOU).value.postIds)
        advanceTimeBy(1)
        runCurrent()
        assertFalse(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        assertEquals(listOf("b"), store.tab(FeedKind.FOR_YOU).value.postIds)
        job.join()
    }

    /** The store outlives the screen that asked: a cancelled refresh mustn't leave the spinner stuck. */
    @Test fun cancelled_refresh_does_not_stay_refreshing() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        val never = CompletableDeferred<Page<Post>>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } coAnswers { never.await() }
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        val job = launch { store.refresh(FeedKind.FOR_YOU) }
        runCurrent()
        assertTrue(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        job.cancelAndJoin()
        assertFalse(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
    }

    @Test fun merge_keeps_local_viewer_state_takes_server_counts() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.feed(any(), null, any()) } returnsMany listOf(
            Page(listOf(post("p1", liked = true, likes = 5)), null),
            Page(listOf(post("p1", liked = false, likes = 9)), null),
        )
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.refresh(FeedKind.FOR_YOU) // local: liked=true, likes=5
        store.refresh(FeedKind.FOR_YOU) // server: liked=false, likes=9

        assertTrue(store.post("p1")!!.isLiked)    // viewer state preserved
        assertEquals(9, store.post("p1")!!.likes)  // server count wins
    }
}
