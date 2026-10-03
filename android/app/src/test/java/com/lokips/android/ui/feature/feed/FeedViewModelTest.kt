package com.lokips.android.ui.feature.feed

import com.lokips.android.core.common.AppForegroundTracker
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.common.MutedWords
import com.lokips.android.core.network.Page
import com.lokips.android.data.model.NewPostAuthor
import com.lokips.android.data.model.NewPostsResponse
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * The Social feed's "N new posts" pill (Blank 65 B2) and the app-reopen
 * refresh (B3), on virtual time.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class FeedViewModelTest {

    private val dispatcher = StandardTestDispatcher()
    private val repo = mockk<PostRepository>(relaxed = true)
    private val muted = mockk<MutedWords> { every { isMuted(any()) } returns false }
    private val blocks = mockk<AccountBlockStore> { every { isHidden(any()) } returns false }
    private var now = 0L
    private val tracker = AppForegroundTracker { now }
    private val store = FeedStore(repo, object : Haptics { override fun lightTap() {} }, CoroutineScope(dispatcher))

    private val viewModels = ViewModelStore()

    @Before fun setUp() = Dispatchers.setMain(dispatcher)

    @After fun tearDown() = Dispatchers.resetMain()

    private fun newVm(): FeedViewModel =
        ViewModelProvider(
            viewModels,
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T =
                    FeedViewModel(store, repo, muted, blocks, tracker) as T
            },
        )[FeedViewModel::class.java]

    /**
     * runTest that always clears the VM (cancelling its two-minute poll loop),
     * so a failed assertion fails the test instead of leaving the loop spinning
     * on the virtual clock.
     */
    private fun feedTest(body: suspend TestScope.() -> Unit) = runTest(dispatcher) {
        try {
            body()
        } finally {
            viewModels.clear()
        }
    }

    private fun post(id: String) = Post(
        id = id, userId = "u-$id", authorName = "A", authorHandle = "a", content = id,
        media = emptyList(), hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = 0, reposts = 0, comments = 0, shares = 0, impressions = 0,
    )

    private fun author(n: Int) = NewPostAuthor(id = "a$n", name = "Author $n", username = "author$n")

    private val ids get() = store.tab(FeedKind.FOR_YOU).value.postIds

    /** A VM whose first batch (served at 1000) has landed. */
    private fun TestScope.loadedVm(): FeedViewModel {
        val vm = newVm()
        runCurrent()
        assertEquals(1_000L, store.tab(FeedKind.FOR_YOU).value.servedAt)
        return vm
    }

    private fun TestScope.scrollEvents(vm: FeedViewModel): MutableList<Unit> {
        val events = mutableListOf<Unit>()
        backgroundScope.launch { vm.scrollToTop.collect { events += it } }
        runCurrent()
        return events
    }

    @Test
    fun `checks when the feed comes into view, then every two minutes, and stops when it leaves`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returns Page(listOf(post("a")), null, servedAt = 1_000L)
        coEvery { repo.newPostsSince(1_000L) } returns NewPostsResponse(0)
        val vm = loadedVm()

        vm.onFeedVisible()
        runCurrent()
        coVerify(exactly = 1) { repo.newPostsSince(1_000L) }

        advanceTimeBy(FeedViewModel.NEW_POSTS_POLL_MS - 1)
        runCurrent()
        coVerify(exactly = 1) { repo.newPostsSince(1_000L) }
        advanceTimeBy(1)
        runCurrent()
        coVerify(exactly = 2) { repo.newPostsSince(1_000L) }

        vm.onFeedHidden()
        advanceTimeBy(10 * FeedViewModel.NEW_POSTS_POLL_MS)
        runCurrent()
        coVerify(exactly = 2) { repo.newPostsSince(1_000L) }

        // Back into view (returning from a post): asks straight away.
        vm.onFeedVisible()
        runCurrent()
        coVerify(exactly = 3) { repo.newPostsSince(1_000L) }
        vm.onFeedHidden()
    }

    @Test
    fun `a count shows the pill with three faces, and a tap brings those posts first from the top`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returns Page(listOf(post("a"), post("b")), null, servedAt = 1_000L)
        coEvery { repo.newPostsSince(1_000L) } returns NewPostsResponse(5, listOf(author(1), author(2), author(3), author(4)))
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, 1_000L) } returns
            Page(listOf(post("n2"), post("n1"), post("c")), null, servedAt = 2_000L)
        val vm = loadedVm()
        val events = scrollEvents(vm)

        vm.onFeedVisible()
        runCurrent()
        val pill = vm.newPosts.value!!
        assertEquals(5, pill.count)
        assertEquals(listOf("a1", "a2", "a3"), pill.authors.map { it.id })
        assertEquals("5 new posts", pill.label)

        vm.showNewPosts()
        runCurrent()
        assertNull(vm.newPosts.value)
        assertEquals(listOf("n2", "n1", "c"), ids)
        assertEquals(2_000L, store.tab(FeedKind.FOR_YOU).value.servedAt)
        assertEquals(1, events.size)
        coVerify(exactly = 1) { repo.feed(FeedKind.FOR_YOU, null, 20, null, 1_000L) }

        // The next check counts from the new batch.
        coEvery { repo.newPostsSince(2_000L) } returns NewPostsResponse(0)
        advanceTimeBy(FeedViewModel.NEW_POSTS_POLL_MS)
        runCurrent()
        coVerify(exactly = 1) { repo.newPostsSince(2_000L) }
        assertNull(vm.newPosts.value)
        vm.onFeedHidden()
    }

    @Test
    fun `pill label caps at 99+`() {
        assertEquals("1 new post", NewPostsPill(1, emptyList()).label)
        assertEquals("99 new posts", NewPostsPill(99, emptyList()).label)
        assertEquals("99+ new posts", NewPostsPill(100, emptyList()).label)
        assertEquals("99+ new posts", NewPostsPill(1_234, emptyList()).label)
    }

    @Test
    fun `a check that was overtaken by a refresh is dropped`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returnsMany listOf(
            Page(listOf(post("a")), null, servedAt = 1_000L),
            Page(listOf(post("b")), null, servedAt = 3_000L),
        )
        val answer = CompletableDeferred<NewPostsResponse>()
        coEvery { repo.newPostsSince(1_000L) } coAnswers { answer.await() }
        val vm = loadedVm()

        vm.onFeedVisible()
        runCurrent() // the check is in flight
        vm.refresh() // pull-to-refresh lands first
        runCurrent()
        assertEquals(3_000L, store.tab(FeedKind.FOR_YOU).value.servedAt)

        answer.complete(NewPostsResponse(4, listOf(author(1))))
        runCurrent()
        assertNull(vm.newPosts.value)
        vm.onFeedHidden()
    }

    @Test
    fun `coming back to the app keeps the feed for a beat, then refreshes visibly for at least 800ms, from the top`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returnsMany listOf(
            Page(listOf(post("a")), null, servedAt = 1_000L),
            Page(listOf(post("b"), post("c")), null, servedAt = 5_000L),
        )
        coEvery { repo.newPostsSince(any()) } returns NewPostsResponse(0)
        val vm = loadedVm()
        val events = scrollEvents(vm)
        vm.onFeedVisible()
        runCurrent()
        coVerify(exactly = 1) { repo.newPostsSince(1_000L) }

        // Home button: the feed pauses, the app goes to the background…
        vm.onFeedHidden()
        tracker.movedToBackground()
        now += 60_000
        // …and comes back with the feed still the screen in view.
        tracker.movedToForeground()
        vm.onFeedVisible()
        runCurrent()
        // No pill check — the refresh is about to replace this batch — and the old feed stays up for now.
        coVerify(exactly = 1) { repo.newPostsSince(1_000L) }
        assertFalse(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        assertEquals(listOf("a"), ids)

        advanceTimeBy(FeedViewModel.REOPEN_DELAY_MS)
        runCurrent()
        assertTrue(store.tab(FeedKind.FOR_YOU).value.isRefreshing)

        // The network answered instantly; the spinner still shows for its minimum.
        advanceTimeBy(FeedViewModel.REOPEN_MIN_SPINNER_MS - 1)
        runCurrent()
        assertTrue(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        assertEquals(listOf("a"), ids)
        assertEquals(0, events.size)

        advanceTimeBy(1)
        runCurrent()
        assertFalse(store.tab(FeedKind.FOR_YOU).value.isRefreshing)
        assertEquals(listOf("b", "c"), ids)
        assertEquals(1, events.size)
        coVerify(exactly = 2) { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) }
        vm.onFeedHidden()
    }

    @Test
    fun `returning to the feed inside the app never refreshes it`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returns Page(listOf(post("a")), null, servedAt = 1_000L)
        coEvery { repo.newPostsSince(1_000L) } returns NewPostsResponse(0)
        val vm = loadedVm()

        vm.onFeedVisible()
        runCurrent()
        vm.onFeedHidden() // opened a post
        now += 5_000
        vm.onFeedVisible() // back
        advanceTimeBy(5_000)
        runCurrent()

        coVerify(exactly = 1) { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) }
        coVerify(exactly = 2) { repo.newPostsSince(1_000L) }
        vm.onFeedHidden()
    }

    @Test
    fun `a return from the background that happened on another screen doesn't refresh the feed later`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returns Page(listOf(post("a")), null, servedAt = 1_000L)
        coEvery { repo.newPostsSince(1_000L) } returns NewPostsResponse(2, listOf(author(1)))
        val vm = loadedVm()

        // The app went away and came back on, say, Messages…
        tracker.movedToBackground()
        tracker.movedToForeground()
        // …and the user walks back to the feed half a minute later.
        now += 30_000
        vm.onFeedVisible()
        advanceTimeBy(5_000)
        runCurrent()

        coVerify(exactly = 1) { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) }
        assertEquals(2, vm.newPosts.value?.count)
        vm.onFeedHidden()
    }

    @Test
    fun `leaving the feed during the beat cancels the reopen refresh`() = feedTest {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) } returns Page(listOf(post("a")), null, servedAt = 1_000L)
        val vm = loadedVm()

        tracker.movedToBackground()
        tracker.movedToForeground()
        vm.onFeedVisible()
        runCurrent()
        vm.onFeedHidden() // tapped a post straight away
        advanceTimeBy(5_000)
        runCurrent()

        coVerify(exactly = 1) { repo.feed(FeedKind.FOR_YOU, null, 20, null, null) }
    }
}
