package com.lokips.android.ui.feature.analytics

import com.lokips.android.core.network.Page
import com.lokips.android.data.model.AnalyticsDashboard
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.AdRepository
import com.lokips.android.data.repository.AnalyticsRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.SessionManager
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

/**
 * R3: Analytics Pro reads engagement only from `/analytics/dashboard` (bots
 * excluded server-side) and never from the posts' visible counters, which
 * include bot likes and replies (§15).
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AnalyticsProViewModelTest {

    @Before fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
    }

    private val me = User(id = "me", name = "Me", username = "me")

    /** Visible counters: 50 likes / 20 replies include bot activity. */
    private val post = Post(
        id = "p1", userId = "me", authorName = "Me", authorHandle = "me", content = "hi",
        media = emptyList(), hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "t", createdAt = 0, likes = 50, reposts = 4, comments = 20,
        shares = 0, impressions = 400,
    )

    private fun overview(totalReplies: Int?) = AnalyticsDashboard.Overview(
        totalPosts = 1, totalLikes = 7, totalReposts = 1, totalImpressions = 400,
        totalFollowers = 0, totalTools = 0, profileViews = 0, totalReplies = totalReplies,
    )

    private fun loadedVm(dashboard: () -> AnalyticsDashboard): AnalyticsProViewModel {
        val analytics = mockk<AnalyticsRepository>()
        coEvery { analytics.dashboard() } answers { dashboard() }
        val posts = mockk<PostRepository>()
        coEvery { posts.postsByUser("me", null, any()) } returns Page(listOf(post), null)
        val session = mockk<SessionManager>()
        every { session.user } returns me
        // Unstubbed strict mocks throw; the view model already treats those
        // sections as empty, which is all these tests need from them.
        return AnalyticsProViewModel(
            analytics, posts, mockk<ToolRepository>(), mockk<UserRepository>(),
            mockk<FollowRepository>(), mockk<AdRepository>(), session,
        ).also { it.load() }
    }

    @Test fun totals_and_top_posts_come_from_the_bot_free_dashboard() {
        val ui = loadedVm {
            AnalyticsDashboard(
                overview(totalReplies = 2),
                listOf(AnalyticsDashboard.TopPost("p1", "hi", likes = 7, impressions = 400, replies = 2, reposts = 1)),
            )
        }.ui.value

        assertEquals(7, ui.totalLikes)
        assertEquals(2, ui.totalReplies)
        assertEquals(1, ui.totalReposts)
        assertEquals(400, ui.totalImpressions)
        assertEquals(10, ui.totalEngagement)
        assertEquals(2.5, ui.engagementRate!!, 0.0001)
        assertEquals(
            listOf(AnalyticsProViewModel.PostStat("p1", "hi", impressions = 400, likes = 7, replies = 2, reposts = 1)),
            ui.posts,
        )
    }

    @Test fun older_server_without_replies_shows_dashes_not_post_counters() {
        val ui = loadedVm {
            AnalyticsDashboard(overview(totalReplies = null), listOf(AnalyticsDashboard.TopPost("p1", "hi", 7, 400)))
        }.ui.value

        assertEquals(7, ui.totalLikes)
        assertNull(ui.totalReplies)
        assertNull(ui.totalEngagement)
        assertNull(ui.engagementRate)
        assertNull(ui.posts!!.single().replies)
    }

    @Test fun failed_dashboard_never_falls_back_to_visible_counters() {
        val ui = loadedVm { throw IllegalStateException("offline") }.ui.value

        assertNull(ui.totalLikes)
        assertNull(ui.totalReplies)
        assertNull(ui.totalReposts)
        assertNull(ui.totalImpressions)
        assertNull(ui.totalEngagement)
        assertNull(ui.engagementRate)
        assertNull(ui.posts)
        // Non-engagement figures still load from their own sources.
        assertEquals(1, ui.totalPosts)
    }
}
