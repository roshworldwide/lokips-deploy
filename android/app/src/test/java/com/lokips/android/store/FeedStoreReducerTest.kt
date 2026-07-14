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
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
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

    @Test fun refresh_populates_cache_and_preserves_order() = runTest {
        val repo = mockk<PostRepository>()
        coEvery { repo.feed(any(), null, any()) } returns Page(listOf(post("p1"), post("p2")), "cur")
        val store = FeedStore(repo, NoopHaptics, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

        store.refresh(FeedKind.FOR_YOU)

        assertEquals(listOf("p1", "p2"), store.tab(FeedKind.FOR_YOU).value.postIds)
        assertEquals("p1", store.post("p1")?.id)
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
