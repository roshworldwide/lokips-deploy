package com.lokips.android.ui.feature.profile

import com.lokips.android.core.auth.TokenStore
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.network.AuthEventBus
import com.lokips.android.core.network.Page
import com.lokips.android.data.model.FollowResponse
import com.lokips.android.data.model.User
import com.lokips.android.data.remote.LokipsApi
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.ProfileCache
import com.lokips.android.store.SessionManager
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * Blank 67 B7 / P-k: following someone must survive leaving and refreshing
 * their profile — "Following" (or "Requested" for a private account) with the
 * server's count, never "Follow" again or a second +1.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class FollowStateTest {

    private val dispatcher = StandardTestDispatcher()

    @Before fun setUp() = Dispatchers.setMain(dispatcher)

    @After fun tearDown() = Dispatchers.resetMain()

    private val me = User(id = "me", name = "Me", username = "me", following = 3, followingList = listOf("x"))

    private fun target(
        isPrivate: Boolean = false,
        followers: Int = 10,
        isFollowing: Boolean? = null,
        requested: Boolean? = null,
    ) = User(
        id = "b", name = "Bea", username = "bea", followers = followers, isPrivate = isPrivate,
        isFollowing = isFollowing, isFollowRequested = requested,
    )

    /** A real SessionManager, signed in as [me] — what setFollowing writes to. */
    private fun session(scope: CoroutineScope = CoroutineScope(Dispatchers.Unconfined)): SessionManager {
        val tokens = mockk<TokenStore>(relaxed = true) { every { read() } returns null }
        return SessionManager(
            authRepository = mockk(relaxed = true),
            tokenStore = tokens,
            authEventBus = AuthEventBus(),
            multiAccountStore = mockk(relaxed = true),
            json = Json { ignoreUnknownKeys = true },
            pushTokenStore = mockk(relaxed = true),
            context = RuntimeEnvironment.getApplication(),
            scope = scope,
        ).also { it.applyUpdatedUser(me) }
    }

    @Test
    fun `setFollowing updates the signed-in user's following list and count`() {
        val s = session()
        s.setFollowing("b", true)
        assertEquals(listOf("x", "b"), s.user?.followingList)
        assertEquals(4, s.user?.following)
        s.setFollowing("b", true) // idempotent
        assertEquals(4, s.user?.following)
        s.setFollowing("x", false)
        assertEquals(listOf("b"), s.user?.followingList)
        assertEquals(3, s.user?.following)
    }

    @Test
    fun `every follow call is recorded in the session and the profile cache`() = runTest(dispatcher) {
        val api = mockk<LokipsApi>()
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        cache.put(target(followers = 10))
        val repo = FollowRepository(api, Json { ignoreUnknownKeys = true }, s, cache)

        coEvery { api.follow("b") } returns FollowResponse(isFollowing = true, pending = false, followers = 11)
        repo.follow("b")
        assertTrue("b" in s.user!!.followingList)
        assertEquals(true, cache.user("bea")?.isFollowing)
        assertEquals(11, cache.user("bea")?.followers)

        coEvery { api.unfollow("b") } returns FollowResponse(isFollowing = false, pending = false, followers = 10)
        repo.unfollow("b")
        assertFalse("b" in s.user!!.followingList)
        assertEquals(10, cache.user("bea")?.followers)
    }

    @Test
    fun `a request to a private account is not a follow`() = runTest(dispatcher) {
        val api = mockk<LokipsApi>()
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        cache.put(target(isPrivate = true, followers = 10))
        val repo = FollowRepository(api, Json { ignoreUnknownKeys = true }, s, cache)
        coEvery { api.follow("b") } returns FollowResponse(isFollowing = false, pending = true, followers = 10)

        repo.follow("b")

        assertFalse("b" in s.user!!.followingList)
        assertEquals(true, cache.user("bea")?.isFollowRequested)
        assertEquals(10, cache.user("bea")?.followers)
    }

    // ── The profile screen ───────────────────────────────────────────────

    private val users = mockk<UserRepository>()
    private val follows = mockk<FollowRepository>()
    private val posts = mockk<PostRepository>(relaxed = true) {
        coEvery { postsByUser(any(), any(), any()) } returns Page(emptyList(), null)
    }

    private fun profileVm(s: SessionManager, cache: ProfileCache) = ProfileViewModel(
        feedStore = FeedStore(posts, object : Haptics { override fun lightTap() {} }, CoroutineScope(Dispatchers.Unconfined)),
        userRepository = users,
        postRepository = posts,
        toolRepository = mockk(relaxed = true),
        opinionRepository = mockk(relaxed = true),
        followRepository = follows,
        messageRepository = mockk(relaxed = true),
        blockRepository = mockk(relaxed = true),
        sessionManager = s,
        profileCache = cache,
    )

    @Test
    fun `the server's isFollowing wins over a stale following list`() = runTest(dispatcher) {
        val s = session() // followingList has no "b"
        coEvery { users.byUsername("bea") } returns target(isFollowing = true, followers = 11)
        val vm = profileVm(s, ProfileCache(s, CoroutineScope(Dispatchers.Unconfined)))
        vm.load("bea")
        advanceUntilIdle()
        assertTrue(vm.ui.value.isFollowing)
        assertEquals(11, vm.ui.value.followersCount)
    }

    @Test
    fun `follow, then refresh - still Following with the server's count, not +2`() = runTest(dispatcher) {
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        coEvery { users.byUsername("bea") } returns target(followers = 10, isFollowing = false)
        coEvery { follows.follow("b") } returns FollowResponse(isFollowing = true, pending = false, followers = 11)
        val vm = profileVm(s, cache)
        vm.load("bea")
        advanceUntilIdle()

        vm.toggleFollow()
        assertTrue(vm.ui.value.isFollowing) // optimistic
        assertEquals(11, vm.ui.value.followersCount)
        advanceUntilIdle()
        assertEquals(11, vm.ui.value.followersCount)

        // The server now says what's true; a refresh must show exactly that.
        coEvery { users.byUsername("bea") } returns target(followers = 11, isFollowing = true)
        vm.refresh()
        advanceUntilIdle()
        assertTrue(vm.ui.value.isFollowing)
        assertEquals(11, vm.ui.value.followersCount)
        assertFalse(vm.ui.value.isRefreshing)
        coVerify(exactly = 1) { follows.follow("b") }
    }

    @Test
    fun `a private account shows Requested with no +1, and that survives a refresh`() = runTest(dispatcher) {
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        coEvery { users.byUsername("bea") } returns target(isPrivate = true, followers = 10, isFollowing = false, requested = false)
        coEvery { follows.follow("b") } returns FollowResponse(isFollowing = false, pending = true, followers = 10)
        val vm = profileVm(s, cache)
        vm.load("bea")
        advanceUntilIdle()

        vm.toggleFollow()
        assertTrue(vm.ui.value.followRequested)
        assertFalse(vm.ui.value.isFollowing)
        assertEquals(10, vm.ui.value.followersCount)
        advanceUntilIdle()
        assertTrue(vm.ui.value.followRequested)

        coEvery { users.byUsername("bea") } returns target(isPrivate = true, followers = 10, isFollowing = false, requested = true)
        vm.refresh()
        advanceUntilIdle()
        assertTrue(vm.ui.value.followRequested)
        assertEquals(10, vm.ui.value.followersCount)
    }

    @Test
    fun `tapping Requested withdraws the request`() = runTest(dispatcher) {
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        coEvery { users.byUsername("bea") } returns target(isPrivate = true, followers = 10, isFollowing = false, requested = true)
        coEvery { follows.unfollow("b") } returns FollowResponse(isFollowing = false, pending = false, followers = 10)
        val vm = profileVm(s, cache)
        vm.load("bea")
        advanceUntilIdle()
        assertTrue(vm.ui.value.followRequested)

        vm.toggleFollow()
        advanceUntilIdle()
        assertFalse(vm.ui.value.followRequested)
        coVerify { follows.unfollow("b") }
    }

    @Test
    fun `a failed follow puts everything back`() = runTest(dispatcher) {
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        coEvery { users.byUsername("bea") } returns target(followers = 10, isFollowing = false)
        coEvery { follows.follow("b") } coAnswers {
            delay(10)
            throw com.lokips.android.core.network.ApiError.Server(500, "boom", null)
        }
        val vm = profileVm(s, cache)
        vm.load("bea")
        advanceUntilIdle()
        vm.toggleFollow()
        runCurrent()
        assertTrue(vm.ui.value.followPending)
        advanceUntilIdle()
        assertFalse(vm.ui.value.isFollowing)
        assertEquals(10, vm.ui.value.followersCount)
        assertFalse(vm.ui.value.followPending)
    }

    @Test
    fun `an older server without a count still never double counts`() = runTest(dispatcher) {
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        // Not marked private, but the server only filed a request.
        coEvery { users.byUsername("bea") } returns target(followers = 10)
        coEvery { follows.follow("b") } returns FollowResponse(isFollowing = false, pending = true, followers = null)
        val vm = profileVm(s, cache)
        vm.load("bea")
        advanceUntilIdle()
        vm.toggleFollow()
        advanceUntilIdle()
        assertEquals(10, vm.ui.value.followersCount)
        assertTrue(vm.ui.value.followRequested)
    }

    @Test
    fun `an older server that doesn't say keeps Requested across a refresh - an accepted one doesn't`() = runTest(dispatcher) {
        val s = session()
        val cache = ProfileCache(s, CoroutineScope(Dispatchers.Unconfined))
        // No viewer-relative fields at all: today's server.
        coEvery { users.byUsername("bea") } returns target(isPrivate = true, followers = 10)
        coEvery { follows.follow("b") } returns FollowResponse(isFollowing = false, pending = true)
        val vm = profileVm(s, cache)
        vm.load("bea")
        advanceUntilIdle()
        vm.toggleFollow()
        advanceUntilIdle()

        vm.refresh()
        advanceUntilIdle()
        assertTrue(vm.ui.value.followRequested)
        assertFalse(vm.ui.value.isFollowing)

        // Accepted meanwhile, and the server says so: Following, not Requested.
        coEvery { users.byUsername("bea") } returns target(isPrivate = true, followers = 11, isFollowing = true)
        vm.refresh()
        advanceUntilIdle()
        assertTrue(vm.ui.value.isFollowing)
        assertFalse(vm.ui.value.followRequested)
        assertEquals(11, vm.ui.value.followersCount)
    }
}
