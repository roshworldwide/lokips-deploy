package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalInspectionMode
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.data.model.NewPostAuthor
import com.lokips.android.ui.feature.feed.FeedContent
import com.lokips.android.ui.feature.feed.NewPostsPill
import com.lokips.android.ui.theme.LokipsTheme
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the Social home feed in its populated state — header, tab
 * pills, the Trending discover card and a column of post cards ending in "You're
 * all caught up" — for side-by-side review against iOS `FeedTabView`. Roborazzi
 * renders [FeedContent] via Robolectric. Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class FeedScreenshotTest {

    private val fiveHoursAgo = 1_750_000_000_000L

    private fun post(
        id: String,
        author: String,
        handle: String,
        content: String,
        hashtags: List<String>,
        likes: Int,
        reposts: Int,
        comments: Int,
        impressions: Int,
        isLiked: Boolean = false,
    ) = Post(
        id = id, userId = handle, authorName = author, authorHandle = handle,
        authorAvatar = null, content = content, media = emptyList(), mediaType = null,
        hashtags = hashtags,
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = likes, reposts = reposts, comments = comments, shares = 3, impressions = impressions,
        isLiked = isLiked,
    )

    private val posts = listOf(
        post(
            "p1", "Christy Flatley", "christy",
            "Just shipped the Android feed port — the post card now matches the web pixel-for-pixel. Huge thanks to @alex_johnson for the review. 🚀 #Android #Compose",
            hashtags = listOf("Android", "Compose"),
            likes = 1284, reposts = 96, comments = 143, impressions = 91_500,
        ),
        post(
            "p2", "Alex Johnson", "alex_johnson",
            "Hot take: a single source of truth for feed state means an optimistic like anywhere reflects everywhere. #Compose #StateManagement",
            hashtags = listOf("Compose", "StateManagement"),
            likes = 412, reposts = 41, comments = 34, impressions = 12_400, isLiked = true,
        ),
        post(
            "p3", "Priya Nair", "priyacodes",
            "Dark mode mirrors the web theme exactly — X-style dim surfaces and the #1D9BF0 brand blue. #Android #DesignSystems",
            hashtags = listOf("Android", "DesignSystems"),
            likes = 87, reposts = 8, comments = 12, impressions = 3_900,
        ),
    )

    private val pill = NewPostsPill(
        count = 12,
        authors = listOf(
            NewPostAuthor("u1", "Meera Shah", "meera"),
            NewPostAuthor("u2", "Arjun Rao", "arjun"),
            NewPostAuthor("u3", "Diya Kapoor", "diya"),
        ),
    )

    @Composable
    private fun Frame(
        dark: Boolean,
        newPosts: NewPostsPill? = null,
        tab: FeedStore.TabState = FeedStore.TabState(hasMore = false),
    ) {
        val ctx = RuntimeEnvironment.getApplication()
        val store = FeedStore(
            mockk<PostRepository>(relaxed = true),
            object : Haptics { override fun lightTap() {} },
            CoroutineScope(Dispatchers.Unconfined),
        )
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(
                LocalFeedStore provides store,
                LocalCurrentUser provides null,
                LocalAccountBlockStore provides AccountBlockStore(ctx, Json {}),
                LocalToastController provides ToastController(),
                LocalInspectionMode provides true,
            ) {
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                    FeedContent(
                        posts = posts,
                        tab = tab,
                        onOpenDrawer = {},
                        unreadNotifications = 3,
                        onOpenNotifications = {},
                        onOpenSearch = {},
                        onOpenCompose = {},
                        onOpenWebNetwork = {},
                        onOpenPost = {},
                        onOpenProfile = {},
                        onOpenHashtag = {},
                        onRefresh = {},
                        onLoadMore = {},
                        newPosts = newPosts,
                    )
                }
            }
        }
    }

    @Test
    fun feed_light() = captureRoboImage("screenshots/phase7/feed_light.png") { Frame(false) }

    @Test
    fun feed_dark() = captureRoboImage("screenshots/phase7/feed_dark.png") { Frame(true) }

    // ── Blank 65 ─────────────────────────────────────────────────────────────

    /** The "N new posts" pill: three authors' faces and the count. */
    @Test
    fun feed_new_posts_light() = captureRoboImage("screenshots/blank65/feed_new_posts_light.png") { Frame(false, pill) }

    @Test
    fun feed_new_posts_dark() = captureRoboImage("screenshots/blank65/feed_new_posts_dark.png") { Frame(true, pill) }

    @Test
    fun feed_new_posts_99_plus_light() = captureRoboImage("screenshots/blank65/feed_new_posts_99plus_light.png") {
        Frame(false, NewPostsPill(140, pill.authors.take(1)))
    }

    /** Coming back to the app: the last feed stays, with the refresh spinner over it. */
    @Test
    fun feed_reopen_refreshing_light() = captureRoboImage("screenshots/blank65/feed_reopen_refreshing_light.png") {
        Frame(false, tab = FeedStore.TabState(hasMore = false, isRefreshing = true))
    }
}
