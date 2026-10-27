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
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Exercises the single-source-of-truth cache reducer — mirror of iOS FeedStore. */
@OptIn(ExperimentalCoroutinesApi::class)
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

    @Test fun refresh_populates_cache_with_the_whole_page() = runTest {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p1"), post("p2")), null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.refresh(FeedKind.FOR_YOU)

        assertEquals(listOf("p1", "p2"), store.tab(FeedKind.FOR_YOU).value.postIds)
        assertEquals("p1", store.post("p1")?.id)
        assertEquals("p2", store.post("p2")?.id)
    }

    /**
     * The server builds the social feed in three phases (followed-unviewed,
     * then trending topics grouped together, then everyone else), so the
     * client must keep its order exactly — the old client-side shuffle would
     * scatter the phases and split each topic's posts.
     */
    @Test fun refresh_keeps_the_server_order_of_a_full_feed() = runTest {
        val serverOrder = (1..20).map { "p$it" }
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(any(), null, any()) } returns Page(serverOrder.map { post(it) }, null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        repeat(5) {
            store.refresh(FeedKind.FOR_YOU)
            assertEquals(serverOrder, store.tab(FeedKind.FOR_YOU).value.postIds)
        }
    }

    /**
     * One feed per load: a refresh swaps in the new feed wholesale (the posts
     * already seen drop out server-side) instead of appending to the old one,
     * and never asks for a second page.
     */
    @Test fun refresh_replaces_the_previous_feed_and_never_pages() = runTest {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(any(), null, any()) } returnsMany listOf(
            Page(listOf(post("a1"), post("a2")), null),
            Page(listOf(post("b1"), post("b2"), post("b3")), null),
        )
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.refresh(FeedKind.FOR_YOU)
        store.refresh(FeedKind.FOR_YOU)

        assertEquals(listOf("b1", "b2", "b3"), store.tab(FeedKind.FOR_YOU).value.postIds)
        coVerify(exactly = 2) { repo.feed(FeedKind.FOR_YOU, null, 20) }
        coVerify(exactly = 0) { repo.feed(any(), isNull(inverse = true), any(), any()) }
    }

    /**
     * "Viewed" on the server is any impression, so a post is reported once per
     * session however many times it scrolls back into view.
     */
    @Test fun impressions_are_logged_once_per_post_per_session() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression(any()) } returns true
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        repeat(3) { store.recordImpression("p1") }
        store.recordImpression("p2")

        coVerify(exactly = 1) { repo.logImpression("p1") }
        coVerify(exactly = 1) { repo.logImpression("p2") }
    }

    /**
     * A report that didn't get through (offline, server error) is forgotten,
     * so the post is reported again next time instead of staying "unseen" on
     * the server and coming back in the next feed.
     */
    @Test fun a_failed_impression_is_reported_again_next_time() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression("p1") } returnsMany listOf(false, true)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.recordImpression("p1") // fails
        store.recordImpression("p1") // retried, succeeds
        store.recordImpression("p1") // already reported

        coVerify(exactly = 2) { repo.logImpression("p1") }
    }

    /**
     * A reel is reported on every showing (the Videos screen keeps it to once
     * per slot), so each rewatch lap moves the video's last-seen time. A Social
     * card stays once per feed, and a reel already reported counts for it.
     */
    @Test fun a_reel_is_reported_on_every_showing_while_cards_stay_once_per_feed() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression(any()) } returns true
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.recordImpression("p1") // a Social card
        store.recordReelView("p1") // the same video as a reel
        store.recordReelView("p1") // shown again on the next lap
        store.recordImpression("p1") // the card again: already reported
        store.recordReelView("p2")
        store.recordImpression("p2") // the reel counts for the Social feed

        coVerify(exactly = 3) { repo.logImpression("p1") }
        coVerify(exactly = 1) { repo.logImpression("p2") }
    }

    /** A reel report that fails tells the caller, and is forgotten for the Social feed too. */
    @Test fun a_failed_reel_report_is_handed_back() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression("p1") } returnsMany listOf(false, true)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))
        var failed = 0

        store.recordReelView("p1") { failed++ }
        store.recordImpression("p1") // not reported yet, so the card reports it

        assertEquals(1, failed)
        coVerify(exactly = 2) { repo.logImpression("p1") }
    }

    /**
     * Seeing a post again in a later feed (the server only repeats posts once
     * nothing unseen is left) is reported again, so each new feed starts a new
     * once-per-post count.
     */
    @Test fun a_new_feed_starts_a_new_impression_count() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression(any()) } returns true
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p1")), null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.recordImpression("p1")
        store.recordImpression("p1")
        store.refresh(FeedKind.FOR_YOU)
        store.recordImpression("p1")

        coVerify(exactly = 2) { repo.logImpression("p1") }
    }

    /**
     * The last cards come on screen right above the Refresh button. A refresh
     * waits for their reports first, or the server builds the next feed
     * without them and serves those posts again.
     */
    @Test fun refresh_waits_for_impressions_still_in_flight() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        val reported = CompletableDeferred<Boolean>()
        coEvery { repo.logImpression("p1") } coAnswers { reported.await() }
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p2")), null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(StandardTestDispatcher(testScheduler)))

        store.recordImpression("p1")
        runCurrent() // the report is now on the wire
        val refresh = async { store.refresh(FeedKind.FOR_YOU) }
        runCurrent()
        coVerify(exactly = 0) { repo.feed(any(), any(), any(), any()) }

        reported.complete(true)
        refresh.await()

        coVerify(exactly = 1) { repo.feed(FeedKind.FOR_YOU, null, 20) }
        assertEquals(listOf("p2"), store.tab(FeedKind.FOR_YOU).value.postIds)
    }

    /** ...but only briefly: a report stuck on a slow link can't hold the refresh up. */
    @Test fun refresh_stops_waiting_for_a_stuck_impression() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression("p1") } coAnswers { CompletableDeferred<Boolean>().await() }
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p2")), null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(StandardTestDispatcher(testScheduler)))

        store.recordImpression("p1")
        runCurrent()
        val refresh = async { store.refresh(FeedKind.FOR_YOU) }
        advanceTimeBy(1_499)
        coVerify(exactly = 0) { repo.feed(any(), any(), any(), any()) }
        advanceTimeBy(2)
        refresh.await()

        assertEquals(listOf("p2"), store.tab(FeedKind.FOR_YOU).value.postIds)
    }

    /**
     * Signing out, or into a different account, clears everything the last
     * account left: its feed, its posts (with its liked/saved state) and the
     * posts it already reported as seen — the next account's views of those
     * posts must still be reported.
     */
    @Test fun reset_forgets_the_previous_account() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        coEvery { repo.logImpression(any()) } returns true
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p1", liked = true)), null)
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))
        store.refresh(FeedKind.FOR_YOU)
        store.recordImpression("p1")

        store.reset()

        assertTrue(store.tab(FeedKind.FOR_YOU).value.postIds.isEmpty())
        assertNull(store.post("p1"))
        assertTrue(store.postsById.value.isEmpty())
        store.recordImpression("p1")
        coVerify(exactly = 2) { repo.logImpression("p1") }
    }

    /** A feed that was still loading for the previous account never lands. */
    @Test fun a_refresh_that_lands_after_reset_is_dropped() = runTest {
        val repo = mockk<PostRepository>(relaxed = true)
        val page = CompletableDeferred<Page<Post>>()
        coEvery { repo.feed(any(), null, any()) } coAnswers { page.await() }
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        val refresh = async { store.refresh(FeedKind.FOR_YOU) }
        runCurrent()
        store.reset()
        page.complete(Page(listOf(post("old")), null))
        refresh.await()

        assertTrue(store.tab(FeedKind.FOR_YOU).value.postIds.isEmpty())
        assertFalse(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        assertNull(store.post("old"))
    }

    private fun socialStore() =
        FeedStore(mockk(relaxed = true), NoopHaptics, CoroutineScope(UnconfinedTestDispatcher()))

    /**
     * Back on Social after more than 2 minutes away (the app in the background,
     * or another page on top) it's time for a new feed, as on iOS. A short
     * trip, such as opening a post, keeps the feed the viewer was reading.
     */
    @Test fun social_is_due_a_new_feed_only_after_more_than_2_minutes_away() {
        val store = socialStore()
        assertFalse(store.socialFeedShown(0)) // first open: the empty-store load covers it
        store.socialFeedHidden(10_000) // opened a post
        assertFalse(store.socialFeedShown(40_000)) // back 30 s later
        store.socialFeedHidden(100_000)
        assertFalse(store.socialFeedShown(220_000)) // exactly 2 minutes
        store.socialFeedHidden(300_000) // app in the background
        assertTrue(store.socialFeedShown(420_001))
        store.socialFeedHidden(500_000)
        assertTrue(store.socialFeedShown(5_000_000)) // hours later
    }

    /** Away counts from when Social last left the screen, not from the last feed load. */
    @Test fun time_spent_reading_the_feed_is_not_time_away() {
        val store = socialStore()
        store.socialFeedShown(0)
        store.socialFeedHidden(600_000) // read for 10 minutes, then opened a post
        assertFalse(store.socialFeedShown(630_000))
    }

    /**
     * Back from a second Social screen to the first (Social, Messages, Social
     * from the drawer, then Back) overlaps the two for a moment. That is not
     * a return from away, and the first one's own trips still count.
     */
    @Test fun overlapping_social_screens_count_as_one_visit() {
        val store = socialStore()
        store.socialFeedShown(0) // A
        store.socialFeedHidden(10_000) // A under Messages
        assertTrue(store.socialFeedShown(200_000)) // B from the drawer, 190 s later
        assertFalse(store.socialFeedShown(260_000)) // Back: A starts while B is still up
        store.socialFeedHidden(260_300) // B gone
        store.socialFeedHidden(300_000) // A: opened a post
        assertFalse(store.socialFeedShown(330_000))
        store.socialFeedHidden(340_000)
        assertTrue(store.socialFeedShown(460_001))
    }

    /**
     * A post just published sits at the top of the feed (a local echo). A new
     * feed on the way back from a long compose would drop it straight away.
     */
    @Test fun publishing_a_post_keeps_the_feed_it_was_added_to() {
        val store = socialStore()
        store.socialFeedShown(0)
        store.socialFeedHidden(10_000) // opened the composer
        store.prepend(post("mine"))
        assertFalse(store.socialFeedShown(400_000)) // posted after 6+ minutes
        assertEquals("mine", store.tab(FeedKind.FOR_YOU).value.postIds.first())
    }

    /** Signed out: the next account's empty feed loads anyway, so no second load. */
    @Test fun reset_forgets_when_social_was_left() {
        val store = socialStore()
        store.socialFeedShown(0)
        store.socialFeedHidden(0)
        store.reset()
        assertFalse(store.socialFeedShown(1_000_000))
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
