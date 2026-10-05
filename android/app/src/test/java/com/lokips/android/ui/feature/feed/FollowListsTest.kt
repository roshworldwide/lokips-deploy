package com.lokips.android.ui.feature.feed

import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.FollowResponse
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.net.UnknownHostException

/**
 * Blank 67 P-k on the people lists — "Who to follow" and a hashtag's People
 * tab: the button follows what the server did, so a private account reads
 * "Requested" (not a "Following" it isn't), and tapping it withdraws.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class FollowListsTest {

    private val dispatcher = StandardTestDispatcher()

    @Before fun setUp() = Dispatchers.setMain(dispatcher)

    @After fun tearDown() = Dispatchers.resetMain()

    private val me = User(id = "me", name = "Me", username = "me", followingList = listOf("old"))
    private val open = User(id = "pub", name = "Pub", username = "pub", isPrivate = false)
    private val closed = User(id = "priv", name = "Priv", username = "priv", isPrivate = true)

    private val session = mockk<SessionManager>(relaxed = true) { every { user } returns me }
    private val follows = mockk<FollowRepository>()

    private fun discover(): DiscoverViewModel {
        val users = mockk<UserRepository> { coEvery { suggested(any()) } returns listOf(open, closed) }
        return DiscoverViewModel(users, follows, session)
    }

    private fun hashtag(): HashtagFeedViewModel {
        val store = mockk<FeedStore>(relaxed = true) { every { postsById } returns MutableStateFlow(emptyMap()) }
        return HashtagFeedViewModel(store, mockk(relaxed = true), mockk(relaxed = true), mockk(relaxed = true), follows, session)
    }

    @Test
    fun `who to follow - a private account is Requested, a public one Following`() = runTest(dispatcher) {
        coEvery { follows.follow("priv") } returns FollowResponse(isFollowing = false, pending = true, followers = 5)
        coEvery { follows.follow("pub") } returns FollowResponse(isFollowing = true, pending = false, followers = 9)
        val vm = discover()
        advanceUntilIdle()

        vm.toggleFollow(closed)
        vm.toggleFollow(open)
        advanceUntilIdle()

        assertEquals(setOf("old", "pub"), vm.followed.value)
        assertEquals(setOf("priv"), vm.requested.value)
    }

    @Test
    fun `who to follow - tapping Requested withdraws it`() = runTest(dispatcher) {
        coEvery { follows.follow("priv") } returns FollowResponse(isFollowing = false, pending = true)
        coEvery { follows.unfollow("priv") } returns FollowResponse(isFollowing = false, pending = false)
        val vm = discover()
        vm.toggleFollow(closed)
        advanceUntilIdle()

        vm.toggleFollow(closed)
        advanceUntilIdle()

        coVerify(exactly = 1) { follows.unfollow("priv") }
        assertTrue(vm.requested.value.isEmpty())
        assertEquals(setOf("old"), vm.followed.value)
    }

    @Test
    fun `who to follow - a failed follow puts the button back`() = runTest(dispatcher) {
        coEvery { follows.follow("pub") } throws ApiError.Network(UnknownHostException())
        val vm = discover()
        vm.toggleFollow(open)
        advanceUntilIdle()

        assertEquals(setOf("old"), vm.followed.value)
        assertTrue(vm.requested.value.isEmpty())
    }

    @Test
    fun `hashtag people - the server's answer wins over the optimistic guess`() = runTest(dispatcher) {
        // Marked public on the card, but the server says it only took a request.
        coEvery { follows.follow("pub") } returns FollowResponse(isFollowing = false, pending = true)
        val vm = hashtag()
        vm.load("compose")
        advanceUntilIdle()

        vm.toggleFollow(open)
        assertEquals(setOf("old", "pub"), vm.followed.value) // optimistic
        advanceUntilIdle()

        assertEquals(setOf("old"), vm.followed.value)
        assertEquals(setOf("pub"), vm.requested.value)
    }
}
