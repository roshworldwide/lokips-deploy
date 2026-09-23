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
import com.lokips.android.data.model.TrendingTopic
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
import com.lokips.android.ui.feature.search.SearchContent
import com.lokips.android.ui.feature.search.SearchTab
import com.lokips.android.ui.feature.search.SearchViewModel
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
 * Headless renders of the rebuilt Search section (desktop `SearchPage` parity:
 * Trending | News | People tabs under the pill search bar). No emulator:
 * Roborazzi renders [SearchContent] via Robolectric.
 * Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class SearchScreenshotTest {

    private val fiveHoursAgo = 1_750_000_000_000L

    private fun user(
        id: String,
        name: String,
        username: String,
        bio: String,
        followers: Int,
        verified: Boolean = false,
    ) = User(
        id = id, name = name, username = username, email = "$username@example.com",
        bio = bio, avatar = null, type = UserType.INDIVIDUAL, isVerified = verified,
        joinedDate = "2021-03-01", createdAt = 1_614_556_800_000L,
        subscriptionTier = if (verified) SubscriptionTier.PORTFOLIO else SubscriptionTier.FREE,
        followers = followers, following = 312,
        interests = emptyList(), followingList = emptyList(),
    )

    private fun post(id: String, author: String, handle: String, content: String, likes: Int) = Post(
        id = id, userId = "u-$handle", authorName = author, authorHandle = handle,
        authorAvatar = null, content = content, media = emptyList(), mediaType = null,
        hashtags = listOf("news"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = likes, reposts = 12, comments = 34, shares = 3, impressions = 5_400,
    )

    private val topics = listOf(
        TrendingTopic(tag = "ai", count = 1_240),
        TrendingTopic(tag = "design", count = 860),
        TrendingTopic(tag = "startups", count = 402),
        TrendingTopic(tag = "climatetech", count = 122),
        TrendingTopic(tag = "compose", count = 1),
    )

    private val newsPosts = listOf(
        post(
            "n1", "TechNews Daily", "technews",
            "BREAKING: New AI breakthrough in medical diagnosis shows 95% accuracy in early cancer detection. #AIRevolution #Healthcare",
            2_340,
        ),
        post(
            "n2", "Climate Report", "climatereport",
            "UPDATE: Global climate summit reaches historic agreement on carbon reduction targets. #ClimateChange #NetZero",
            4_560,
        ),
    )

    private val people = listOf(
        user("u1", "Alex Johnson", "alexj", "Product designer crafting delightful interfaces. Coffee, code and clean type.", 18_400, verified = true),
        user("u2", "Priya Menon", "priyam", "Design systems lead. Building the future of accessible UI.", 9_820),
    )

    private val trendingState = SearchViewModel.UiState(
        tab = SearchTab.TRENDING,
        topics = topics,
    )

    private val newsState = SearchViewModel.UiState(
        tab = SearchTab.NEWS,
        news = newsPosts,
    )

    private val peopleState = SearchViewModel.UiState(
        query = "design",
        tab = SearchTab.PEOPLE,
        people = people,
        followState = mapOf("u2" to true),
    )

    @Composable
    private fun Frame(dark: Boolean, state: SearchViewModel.UiState) {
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
                    SearchContent(ui = state)
                }
            }
        }
    }

    @Test
    fun search_trending_light() =
        captureRoboImage("screenshots/phase7/search_light.png") { Frame(false, trendingState) }

    @Test
    fun search_trending_dark() =
        captureRoboImage("screenshots/phase7/search_dark.png") { Frame(true, trendingState) }

    @Test
    fun search_news_light() =
        captureRoboImage("screenshots/phase7/search_news_light.png") { Frame(false, newsState) }

    @Test
    fun search_people_light() =
        captureRoboImage("screenshots/phase7/search_people_light.png") { Frame(false, peopleState) }
}
