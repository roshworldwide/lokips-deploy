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
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.feed.HashtagFeedContent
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
 * Headless render of the hashtag search results in its populated Posts tab —
 * editable search field, Posts/AI Tools/People tabs, Top·Latest sort pills and a
 * column of matching post cards — for side-by-side review against web
 * `HashtagSearch`. Roborazzi renders [HashtagFeedContent] via Robolectric.
 * Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class HashtagFeedScreenshotTest {

    private val fiveHoursAgo = 1_750_000_000_000L

    private fun post(
        id: String,
        author: String,
        handle: String,
        content: String,
        likes: Int,
        reposts: Int,
        comments: Int,
        impressions: Int,
    ) = Post(
        id = id, userId = handle, authorName = author, authorHandle = handle,
        authorAvatar = null, content = content, media = emptyList(), mediaType = null,
        hashtags = listOf("Compose"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = likes, reposts = reposts, comments = comments, shares = 3, impressions = impressions,
    )

    private fun user(id: String, name: String, username: String, bio: String) = User(
        id = id, name = name, username = username, email = "$username@example.com",
        bio = bio, avatar = null, type = UserType.INDIVIDUAL,
        joinedDate = "2021-03-01", createdAt = 1_614_556_800_000L,
        subscriptionTier = SubscriptionTier.FREE,
        followers = 4_200, following = 312,
        interests = emptyList(), followingList = emptyList(),
    )

    private val posts = listOf(
        post(
            "p1", "Christy Flatley", "christy",
            "Rebuilt our whole feed in Jetpack Compose this week — recomposition is finally under control. #Compose",
            likes = 1284, reposts = 96, comments = 143, impressions = 91_500,
        ),
        post(
            "p2", "Alex Johnson", "alex_johnson",
            "The #Compose modifier order caught me again. Padding before background vs after is night and day.",
            likes = 412, reposts = 41, comments = 34, impressions = 12_400,
        ),
        post(
            "p3", "Priya Nair", "priyacodes",
            "Hot tip: hoist your state and keep composables stateless — screenshot tests get trivial. #Compose",
            likes = 87, reposts = 8, comments = 12, impressions = 3_900,
        ),
    )

    private val tools = listOf(
        Tool(
            id = "t1", ownerId = "u9", name = "Compose Inspector", slug = "compose-inspector",
            tagline = "Visualise recomposition counts in real time.", description = "",
            category = "Developer Tools", priceInr = 0, isPublished = true, createdAt = fiveHoursAgo,
            likes = 1_240, saves = 480,
        ),
    )

    private val people = listOf(
        user("u1", "Alex Johnson", "alexj", "Android engineer. Compose, coroutines, clean architecture."),
        user("u2", "Priya Menon", "priyam", "Design systems lead building accessible UI at scale."),
    )

    @Composable
    private fun Frame(dark: Boolean) {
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
                    HashtagFeedContent(
                        tag = "Compose",
                        posts = posts,
                        postsLoading = false,
                        tools = tools,
                        toolsLoading = false,
                        people = people,
                        peopleLoading = false,
                        followed = setOf("u2"),
                        onBack = {},
                        onOpenPost = {},
                        onOpenProfile = {},
                        onOpenHashtag = {},
                        onOpenTool = {},
                        onSubmitQuery = {},
                        onToggleFollow = {},
                    )
                }
            }
        }
    }

    @Test
    fun hashtag_feed_light() = captureRoboImage("screenshots/phase7/hashtag_feed_light.png") { Frame(false) }

    @Test
    fun hashtag_feed_dark() = captureRoboImage("screenshots/phase7/hashtag_feed_dark.png") { Frame(true) }
}
