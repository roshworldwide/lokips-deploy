package com.lokips.android.ui.feature.videos

import android.os.Bundle
import androidx.lifecycle.SavedStateHandle
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.network.Page
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkConstructor
import io.mockk.unmockkConstructor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * The Videos section keeps scrolling: it follows the server's cursor page after
 * page, appending each page in the order the server sent it (the server puts
 * unviewed videos first and keeps one account's videos apart, and serves the
 * viewed ones again once nothing unviewed is left).
 */
@OptIn(ExperimentalCoroutinesApi::class)
class VideosViewModelTest {

    @Before fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
        unmockkConstructor(Bundle::class)
    }

    private fun video(id: String, author: String) = Post(
        id = id, userId = author, authorName = author, authorHandle = author, content = "",
        media = listOf("https://cdn.example/$id.mp4"), mediaType = PostMediaType.VIDEO, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = 0, reposts = 0, comments = 0,
        shares = 0, impressions = 0,
    )

    private fun vm(repo: PostRepository, startPostId: String? = null): VideosViewModel {
        val session = mockk<SessionManager>()
        every { session.user } returns null
        val store = FeedStore(repo, object : Haptics { override fun lightTap() {} }, CoroutineScope(Dispatchers.Unconfined))
        val args = SavedStateHandle(if (startPostId == null) emptyMap() else mapOf("startPostId" to startPostId))
        if (startPostId != null) {
            // toRoute() reads each argument back through a Bundle, which is a
            // stub on the plain JVM — answer for it.
            mockkConstructor(Bundle::class)
            every { anyConstructed<Bundle>().get("startPostId") } returns startPostId
        }
        return VideosViewModel(repo, mockk<FollowRepository>(), store, session, args)
    }

    private fun VideosViewModel.reelIds() = ui.value.reels.map { it.id }

    @Test fun follows_the_cursor_and_appends_pages_in_server_order() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b")), "c1")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c1", 20, "video") } returns
            Page(listOf(video("v3", "a"), video("v4", "c")), "c2")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c2", 20, "video") } returns
            Page(listOf(video("v5", "b")), null)
        val vm = vm(repo)
        assertEquals(listOf("v1", "v2"), vm.reelIds())

        vm.loadMore()
        assertEquals(listOf("v1", "v2", "v3", "v4"), vm.reelIds())
        vm.loadMore()
        assertEquals(listOf("v1", "v2", "v3", "v4", "v5"), vm.reelIds())

        // The server has no more — no further requests.
        vm.loadMore()
        coVerify(exactly = 3) { repo.feed(any(), any(), any(), any()) }
    }

    /**
     * Once every video has been seen the server serves them again, lap after
     * lap, still with a cursor. Those repeats are kept, so the pager never
     * dead-ends; each slot still gets a key of its own.
     */
    @Test fun repeats_are_kept_so_the_videos_never_run_out() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b")), "c1")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c1", 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b")), "c1")
        val vm = vm(repo)

        repeat(3) { vm.loadMore() }

        assertEquals(listOf("v1", "v2", "v1", "v2", "v1", "v2", "v1", "v2"), vm.reelIds())
        assertEquals(8, vm.ui.value.reels.map { it.key }.toSet().size)
        coVerify(exactly = 4) { repo.feed(any(), any(), any(), any()) }
    }

    /** The one server repeat dropped: a video right after itself, within or across pages. */
    @Test fun a_video_right_after_itself_is_dropped() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v1", "a"), video("v2", "b")), "c1")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c1", 20, "video") } returns
            Page(listOf(video("v2", "b"), video("v3", "c"), video("v1", "a")), null)
        val vm = vm(repo)
        assertEquals(listOf("v1", "v2"), vm.reelIds())

        vm.loadMore()

        assertEquals(listOf("v1", "v2", "v3", "v1"), vm.reelIds())
    }

    /**
     * A feed video that isn't on the first page is fetched and put first. The
     * server doesn't know that, so the first time it serves that video it is
     * dropped (it was just watched); a later lap keeps it like any repeat.
     */
    @Test fun the_deep_linked_video_goes_first_and_its_first_server_copy_is_dropped() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("x", "a"), video("y", "b")), "c1")
        coEvery { repo.fetch("s") } returns video("s", "c")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c1", 20, "video") } returns
            Page(listOf(video("s", "c"), video("z", "a")), "c2")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c2", 20, "video") } returns
            Page(listOf(video("s", "c"), video("w", "b")), null)
        val vm = vm(repo, startPostId = "s")
        assertEquals(listOf("s", "x", "y"), vm.reelIds())
        assertEquals(0, vm.ui.value.startIndex)

        vm.loadMore()
        assertEquals(listOf("s", "x", "y", "z"), vm.reelIds())
        vm.loadMore()
        assertEquals(listOf("s", "x", "y", "z", "s", "w"), vm.reelIds())
    }

    /** The deep-linked video isn't followed by another from the same account when it needn't be. */
    @Test fun the_deep_linked_video_is_not_followed_by_its_own_author() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("x", "a"), video("y", "b"), video("z", "c")), null)
        coEvery { repo.fetch("s") } returns video("s", "a")
        val vm = vm(repo, startPostId = "s")

        assertEquals(listOf("s", "y", "x", "z"), vm.reelIds())
    }

    /** Liking a video that fills more than one slot updates every one of them. */
    @Test fun a_like_updates_every_slot_of_that_video() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b"), video("v1", "a")), null)
        val vm = vm(repo)

        vm.toggleLike(vm.ui.value.reels[2]) {}

        val v1 = vm.ui.value.reels.filter { it.id == "v1" }
        assertEquals(2, v1.size)
        assertTrue(v1.all { it.liked && it.likes == 1 })
    }

    /**
     * Every slot the pager settles on is a view, a video repeated on a rewatch
     * lap included: the server orders the next lap by when each video was last
     * shown, so a repeat that went unreported left every lap in the same
     * order. Settling on a slot again (a page landing, swiping back) is the
     * same showing and isn't reported twice.
     */
    @Test fun each_slot_is_reported_once_rewatch_repeats_included() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b")), "c1")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c1", 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b")), "c1")
        coEvery { repo.logImpression(any()) } returns true
        val vm = vm(repo)
        vm.loadMore()
        val reels = vm.ui.value.reels
        assertEquals(listOf("v1", "v2", "v1", "v2"), reels.map { it.id })

        vm.reelSettled(reels[0])
        vm.reelSettled(reels[0]) // a page landed while it was on screen
        vm.reelSettled(reels[1])
        vm.reelSettled(reels[0]) // swiped back to it
        vm.reelSettled(reels[1])
        coVerify(exactly = 1) { repo.logImpression("v1") }
        coVerify(exactly = 1) { repo.logImpression("v2") }

        vm.reelSettled(reels[2]) // the rewatch lap
        vm.reelSettled(reels[3])
        vm.reelSettled(reels[3])
        coVerify(exactly = 2) { repo.logImpression("v1") }
        coVerify(exactly = 2) { repo.logImpression("v2") }
    }

    /** A reel report that doesn't get through is sent again the next time that slot settles. */
    @Test fun a_failed_reel_report_is_sent_again_for_that_slot() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a"), video("v2", "b")), null)
        coEvery { repo.logImpression("v1") } returnsMany listOf(false, true)
        val vm = vm(repo)
        val first = vm.ui.value.reels[0]

        vm.reelSettled(first) // fails
        vm.reelSettled(first) // sent again, gets through
        vm.reelSettled(first) // already reported

        coVerify(exactly = 2) { repo.logImpression("v1") }
    }

    @Test fun a_failed_page_is_retried_on_the_next_call() {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video") } returns
            Page(listOf(video("v1", "a")), "c1")
        coEvery { repo.feed(FeedKind.FOR_YOU, "c1", 20, "video") } throws
            IllegalStateException("offline") andThen Page(listOf(video("v2", "b")), null)
        val vm = vm(repo)

        vm.loadMore()
        assertEquals(listOf("v1"), vm.reelIds())
        vm.loadMore()
        assertEquals(listOf("v1", "v2"), vm.reelIds())
    }

    // spacedAfterStart: the deep-linked start video is [0].

    private fun reel(id: String, author: String) = VideoReel(
        id = id, authorId = author, authorName = author, authorHandle = author, authorAvatar = null,
        video = "https://cdn.example/$id.mp4", likes = 0, reposts = 0, comments = 0,
        liked = false, reposted = false, postId = id,
    )

    private fun List<VideoReel>.ids() = map { it.id }

    @Test fun start_spacing_leaves_a_different_next_author_alone() {
        val reels = listOf(reel("s", "a"), reel("x", "b"), reel("y", "a"))
        assertEquals(reels, spacedAfterStart(reels))
    }

    @Test fun start_spacing_moves_up_the_first_other_author() {
        val reels = listOf(reel("s", "a"), reel("x", "a"), reel("y", "b"), reel("z", "c"))
        assertEquals(listOf("s", "y", "x", "z"), spacedAfterStart(reels).ids())
    }

    @Test fun start_spacing_skips_a_move_that_would_join_two_reels_by_one_account() {
        // Moving y would leave x(a) and z(a) side by side; w's neighbours differ.
        val reels = listOf(reel("s", "a"), reel("x", "a"), reel("y", "b"), reel("z", "a"), reel("w", "c"), reel("v", "d"))
        assertEquals(listOf("s", "w", "x", "y", "z", "v"), spacedAfterStart(reels).ids())
    }

    @Test fun start_spacing_falls_back_to_the_first_other_author() {
        val reels = listOf(reel("s", "a"), reel("x", "a"), reel("y", "b"), reel("z", "a"), reel("w", "b"))
        assertEquals(listOf("s", "y", "x", "z", "w"), spacedAfterStart(reels).ids())
    }

    @Test fun start_spacing_is_a_no_op_when_only_one_account_is_loaded() {
        val reels = listOf(reel("s", "a"), reel("x", "a"), reel("y", "a"))
        assertEquals(reels, spacedAfterStart(reels))
    }
}
