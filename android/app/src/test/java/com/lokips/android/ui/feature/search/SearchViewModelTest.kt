package com.lokips.android.ui.feature.search

import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.Page
import com.lokips.android.data.model.FollowResponse
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.data.repository.SearchRepository
import com.lokips.android.store.SearchCache
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Search → Clips (Blank 65 A2/A3): what loads, and when a new set is dealt. */
@OptIn(ExperimentalCoroutinesApi::class)
class SearchViewModelTest {

    private val searchRepo = mockk<SearchRepository>(relaxed = true)
    private val postRepo = mockk<PostRepository>(relaxed = true)
    private val cache = mockk<SearchCache>(relaxed = true) {
        every { topics } returns null
        every { news } returns null
        every { topicsAreFresh } returns true
        every { newsIsFresh } returns true
        every { results(any()) } returns null
        every { suggestions(any()) } returns null
    }

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @After fun tearDown() = Dispatchers.resetMain()

    private val follows = mockk<FollowRepository>(relaxed = true)

    private fun vm() = SearchViewModel(searchRepo, postRepo, follows, mockk(relaxed = true), cache, mockk(relaxed = true))

    private fun clip(id: String, media: List<String> = listOf("https://cdn.example/$id.mp4")) = Post(
        id = id, userId = "u", authorName = "A", authorHandle = "a", content = id,
        media = media, mediaType = PostMediaType.VIDEO, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = 0, reposts = 0, comments = 0, shares = 0, impressions = 12_400,
    )

    private fun stubClipSessions(vararg batches: List<Post>) {
        coEvery { postRepo.feed(FeedKind.FOR_YOU, null, SearchViewModel.CLIPS_GRID, "video", null) } returnsMany
            batches.map { Page(it, "next") }
    }

    @Test
    fun `opening the Clips tab loads a grid from a new video session every time`() {
        stubClipSessions(listOf(clip("v1"), clip("v2"), clip("broken", media = emptyList())), listOf(clip("v3")))
        val vm = vm()
        coVerify(exactly = 0) { postRepo.feed(any(), any(), any(), "video", any()) }

        vm.selectTab(SearchTab.CLIPS)
        assertEquals(listOf("v1", "v2"), vm.ui.value.clips.map { it.id }) // a post with no media can't be a tile
        assertFalse(vm.ui.value.clipsLoading)

        vm.selectTab(SearchTab.CLIPS) // already there: no reload
        vm.selectTab(SearchTab.NEWS)
        vm.selectTab(SearchTab.CLIPS)
        assertEquals(listOf("v3"), vm.ui.value.clips.map { it.id })
        // 21 per grid, no cursor (= a new random session, unplayed first) — every time.
        coVerify(exactly = 2) { postRepo.feed(FeedKind.FOR_YOU, null, 21, "video", null) }
    }

    @Test
    fun `coming back to the page deals a new set, but only on the Clips tab`() {
        stubClipSessions(listOf(clip("v1")), listOf(clip("v2")), listOf(clip("v3")))
        val vm = vm()
        vm.onScreenStarted() // the page opening
        coVerify(exactly = 0) { postRepo.feed(any(), any(), any(), "video", any()) }

        vm.onScreenStarted() // back from somewhere, on Trending
        coVerify(exactly = 0) { postRepo.feed(any(), any(), any(), "video", any()) }

        vm.selectTab(SearchTab.CLIPS)
        assertEquals(listOf("v1"), vm.ui.value.clips.map { it.id })
        vm.onScreenStarted() // back from the player
        assertEquals(listOf("v2"), vm.ui.value.clips.map { it.id })
        coVerify(exactly = 2) { postRepo.feed(FeedKind.FOR_YOU, null, 21, "video", null) }
    }

    @Test
    fun `a failed load says so and can be retried`() {
        coEvery { postRepo.feed(FeedKind.FOR_YOU, null, 21, "video", null) } throws ApiError.Network(java.io.IOException("offline"))
        val vm = vm()
        vm.selectTab(SearchTab.CLIPS)
        assertTrue(vm.ui.value.clipsFailed)
        assertTrue(vm.ui.value.clips.isEmpty())

        stubClipSessions(listOf(clip("v1")))
        vm.loadClips()
        assertFalse(vm.ui.value.clipsFailed)
        assertEquals(listOf("v1"), vm.ui.value.clips.map { it.id })
    }

    @Test
    fun `the results Clips tab is fed by type=clips for the submitted query`() {
        coEvery { searchRepo.search("cats", any(), any()) } returns SearchResults()
        coEvery { searchRepo.clips("cats", SearchViewModel.RESULT_CLIPS) } returns listOf(clip("c1"), clip("c2"))
        val vm = vm()
        vm.onQueryChange("cats")
        vm.submitSearch()
        assertEquals(ResultTab.POSTS, vm.ui.value.resultTab)
        assertNull(vm.ui.value.resultClips)
        coVerify(exactly = 0) { searchRepo.clips(any(), any()) }

        vm.selectResultTab(ResultTab.CLIPS)
        assertEquals(listOf("c1", "c2"), vm.ui.value.resultClips?.map { it.id })
        vm.selectResultTab(ResultTab.PEOPLE)
        vm.selectResultTab(ResultTab.CLIPS) // same query: kept, not refetched
        coVerify(exactly = 1) { searchRepo.clips("cats", 30) }

        // A new search on the Clips tab fetches that query's clips.
        coEvery { searchRepo.search("#dogs", any(), any()) } returns SearchResults()
        coEvery { searchRepo.clips("#dogs", 30) } returns listOf(clip("d1"))
        vm.onQueryChange("#dogs")
        vm.submitSearch()
        assertEquals(listOf("d1"), vm.ui.value.resultClips?.map { it.id })
    }

    @Test
    fun `results tabs are Posts, People, Tools, Clips and browse tabs are Trending, News, Clips`() {
        assertEquals(listOf("Posts", "People", "Tools", "Clips"), ResultTab.entries.map { it.label })
        assertEquals(listOf("Trending", "News", "Clips"), SearchTab.entries.map { it.label })
    }

    @Test
    fun `People - following a private account reads Requested, and the next tap withdraws it`() {
        coEvery { follows.follow("priv") } returns FollowResponse(isFollowing = false, pending = true, followers = 3)
        coEvery { follows.unfollow("priv") } returns FollowResponse(isFollowing = false, pending = false, followers = 3)
        val vm = vm()

        vm.toggleFollow("priv", following = false)
        assertEquals(false, vm.ui.value.followState["priv"])
        assertTrue("priv" in vm.ui.value.followRequested)

        vm.toggleFollow("priv", following = false)
        coVerify(exactly = 1) { follows.unfollow("priv") }
        assertFalse("priv" in vm.ui.value.followRequested)
    }

    @Test
    fun `People - a row the session already follows unfollows on tap, not a second follow`() {
        coEvery { follows.unfollow("bea") } returns FollowResponse(isFollowing = false, pending = false, followers = 9)
        val vm = vm()

        // What the row showed: "Following", from the session's list.
        vm.toggleFollow("bea", following = true)

        coVerify(exactly = 0) { follows.follow(any()) }
        assertEquals(false, vm.ui.value.followState["bea"])
    }
}
