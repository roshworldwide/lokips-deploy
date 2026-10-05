package com.lokips.android.ui.feature.videos

import androidx.lifecycle.SavedStateHandle
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.Page
import com.lokips.android.data.model.FollowResponse
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The Clips player opened from a Search clip tile (Blank 65 A2): the tapped clip
 * plays first and the Clips stream follows below it.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class VideosViewModelTest {

    private val repo = mockk<PostRepository>(relaxed = true)
    private val session = mockk<SessionManager>(relaxed = true) { every { user } returns null }
    private val store = FeedStore(repo, object : Haptics { override fun lightTap() {} }, CoroutineScope(Dispatchers.Unconfined))

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @After fun tearDown() = Dispatchers.resetMain()

    private fun clip(id: String) = Post(
        id = id, userId = "u-$id", authorName = "A", authorHandle = "a", content = id,
        media = listOf("https://cdn.example/$id.mp4"), mediaType = PostMediaType.VIDEO, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = 0, reposts = 0, comments = 0, shares = 0, impressions = 0,
    )

    private fun vm(startPostId: String?) =
        VideosViewModel(repo, mockk(relaxed = true), store, session, SavedStateHandle(mapOf("startPostId" to startPostId)))

    private fun stubStream(vararg ids: String) {
        coEvery { repo.feed(FeedKind.FOR_YOU, null, 20, "video", null) } returns Page(ids.map(::clip), "next")
    }

    @Test
    fun `a tile from the grid plays first, with the stream after it and no repeat`() {
        stubStream("s1", "tapped", "s2")
        store.cache(listOf(clip("tapped"))) // the grid cached it
        val ui = vm("tapped").ui.value
        assertEquals(listOf("tapped", "s1", "s2"), ui.reels.map { it.id })
        assertEquals(0, ui.startIndex)
        coVerify(exactly = 0) { repo.fetch(any()) }
    }

    @Test
    fun `a clip the store doesn't have is fetched and still plays first`() {
        stubStream("s1", "s2")
        coEvery { repo.fetch("far") } returns clip("far")
        val ui = vm("far").ui.value
        assertEquals(listOf("far", "s1", "s2"), ui.reels.map { it.id })
    }

    @Test
    fun `opened from the bottom bar it is just the stream`() {
        stubStream("s1", "s2")
        val ui = vm(null).ui.value
        assertEquals(listOf("s1", "s2"), ui.reels.map { it.id })
    }

    @Test
    fun `a shared clip that is gone says so instead of playing another clip`() {
        stubStream("s1", "s2")
        coEvery { repo.fetch("deleted") } throws ApiError.NotFound("post not found")
        val ui = vm("deleted").ui.value
        assertTrue(ui.startUnavailable)
        assertTrue(ui.reels.isEmpty())
        assertFalse(ui.isLoading)
    }

    @Test
    fun `offline is said as offline, not as a deleted clip, and nothing else plays`() {
        stubStream("s1")
        coEvery { repo.fetch("shared") } throws ApiError.Network(java.net.UnknownHostException())
        val ui = vm("shared").ui.value
        assertFalse(ui.startUnavailable)
        assertEquals(com.lokips.android.core.network.OFFLINE_MESSAGE, ui.startError)
        assertTrue(ui.reels.isEmpty())
    }

    @Test
    fun `a legacy clip with no media type still opens in the player`() {
        stubStream("s1")
        coEvery { repo.fetch("legacy") } returns clip("legacy").copy(mediaType = null, media = listOf("https://cdn.example/legacy.MOV?sig=1"))
        val ui = vm("legacy").ui.value
        assertEquals(listOf("legacy", "s1"), ui.reels.map { it.id })
        assertFalse(ui.startUnavailable)
    }

    @Test
    fun `following a private author from Clips shows Requested, not Following`() {
        stubStream("s1")
        val follows = mockk<FollowRepository>()
        coEvery { follows.follow("u-s1") } returns FollowResponse(isFollowing = false, pending = true, followers = 3)
        val vm = VideosViewModel(repo, follows, store, session, SavedStateHandle(mapOf("startPostId" to null)))
        val reel = vm.ui.value.reels.single()
        vm.toggleFollow(reel)
        assertTrue("u-s1" in vm.ui.value.requested)
        assertFalse("u-s1" in vm.ui.value.followed)
        // Tapping "Requested" withdraws it.
        coEvery { follows.unfollow("u-s1") } returns FollowResponse(isFollowing = false, pending = false, followers = 3)
        vm.toggleFollow(reel)
        assertFalse("u-s1" in vm.ui.value.requested)
        coVerify { follows.unfollow("u-s1") }
    }
}
