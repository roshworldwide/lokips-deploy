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
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import com.lokips.android.core.common.ClipFrames
import com.lokips.android.data.model.HeroCard
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.SearchNewsResponse
import com.lokips.android.data.model.SearchResults
import com.lokips.android.ui.feature.search.ResultTab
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
 * Headless renders of the Search section (desktop `SearchPage` parity:
 * Trending | News | Clips tabs under the pill search bar, and the
 * Posts | People | Tools | Clips results). No emulator: Roborazzi renders
 * [SearchContent] via Robolectric. Run: `./gradlew recordRoborazziDebug`.
 *
 * Clip tiles show first frames pulled from the videos at runtime; here they
 * are seeded into [ClipFrames] as drawn stand-ins.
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
        TrendingTopic(tag = "ai", count = 1_240, spark = listOf(2, 4, 3, 6, 5, 8, 9)),
        TrendingTopic(tag = "design", count = 860, spark = listOf(5, 3, 6, 4, 7, 7, 6)),
        TrendingTopic(tag = "startups", count = 402, spark = listOf(1, 2, 3, 4, 5, 6, 8)),
        TrendingTopic(tag = "climatetech", count = 122, spark = listOf(3, 2, 4, 3, 5, 4, 6)),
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

    // The admin-curated cards (Admin Dev Handoff §9), drawn to the FrostGlass mock.
    private val trendingHero = HeroCard(
        id = 1, kind = "topic_broadcast", badgeLabel = "Live · Delhi", headline =
            "Paper leak protest turns violent outside CBSE HQ. Police lathi-charge, 19 detained.",
        hashtag = "#paperleak2026", chips = listOf("#PaperLeak", "#Delhi", "Politics"), postCount = 19_200, ctaLabel = "View →",
    )

    private val newsCards = SearchNewsResponse(
        heroes = listOf(
            HeroCard(
                id = 2, kind = "topic_broadcast", badgeLabel = "Breaking", headline =
                    "CBSE cancels Class 12 physics exam nationwide after paper leak claims.",
                hashtag = "#cbse", chips = listOf("Education", "Reuters"), postCount = 42, ctaLabel = "Read Now →",
            ),
        ),
        features = listOf(
            HeroCard(
                id = 3, kind = "external_article", badgeLabel = "The Hindu · 3h",
                headline = "India–Myanmar defence dialogue in Guwahati.", articleUrl = "https://www.thehindu.com/",
                postCount = 28, ctaLabel = "Read Now →",
            ),
        ),
    )

    private val trendingState = SearchViewModel.UiState(
        tab = SearchTab.TRENDING,
        trendingHero = trendingHero,
        topics = topics.mapIndexed { i, t -> t.copy(category = listOf("Tech", "Culture", "Startups", "World", "Tech")[i]) },
    )

    private val newsState = SearchViewModel.UiState(
        tab = SearchTab.NEWS,
        newsCards = newsCards,
        news = newsPosts,
    )

    private val clipViews = listOf(
        12_400, 980, 1_200_000, 45_300, 7, 310, 88_000, 2_100, 640, 19_900, 3_400_000, 150,
        27_000, 5_600, 410, 73_200, 9_800, 1_050, 260_000, 33, 4_400,
    )

    private fun clip(i: Int) = Post(
        id = "clip$i", userId = "u$i", authorName = "Creator $i", authorHandle = "creator$i",
        authorAvatar = null, content = "Clip $i #reels", media = listOf("https://cdn.example/clip$i.mp4"),
        mediaType = PostMediaType.VIDEO, hashtags = listOf("reels"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = 10, reposts = 1, comments = 2, shares = 0, impressions = clipViews[i % clipViews.size],
    )

    private val clips = (0 until 21).map(::clip)

    /** A stand-in "first frame": sky gradient, a sun, and a horizon, per clip. */
    private fun frame(i: Int): Bitmap {
        val skies = listOf(
            0xFF1D9BF0.toInt() to 0xFF8ECDF8.toInt(), 0xFFF91880.toInt() to 0xFFFFD1E6.toInt(),
            0xFF7856FF.toInt() to 0xFFCBBEFF.toInt(), 0xFFFF7A00.toInt() to 0xFFFFD9B3.toInt(),
            0xFF00BA7C.toInt() to 0xFFB3F0DA.toInt(), 0xFF0F1419.toInt() to 0xFF536471.toInt(),
        )
        val (top, bottom) = skies[i % skies.size]
        val w = 360
        val h = 640
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), Paint().apply { shader = LinearGradient(0f, 0f, 0f, h.toFloat(), top, bottom, Shader.TileMode.CLAMP) })
        c.drawCircle(90f + (i * 37 % 180), 180f + (i * 53 % 160), 46f, Paint().apply { color = 0xFFFFF3B0.toInt(); isAntiAlias = true })
        c.drawRect(0f, h * 0.68f, w.toFloat(), h.toFloat(), Paint().apply { color = 0x66000000 })
        return bmp
    }

    private val clipsState = SearchViewModel.UiState(tab = SearchTab.CLIPS, clips = clips)

    private val resultsClipsState = SearchViewModel.UiState(
        query = "reels",
        submittedQuery = "reels",
        searchSubmitted = true,
        results = SearchResults(),
        resultTab = ResultTab.CLIPS,
        resultClips = clips.take(8),
    )

    private val resultsPeopleState = SearchViewModel.UiState(
        query = "design",
        submittedQuery = "design",
        searchSubmitted = true,
        results = SearchResults(users = people),
        resultTab = ResultTab.PEOPLE,
        followState = mapOf("u2" to true),
    )

    @Composable
    private fun Frame(dark: Boolean, state: SearchViewModel.UiState) {
        val ctx = RuntimeEnvironment.getApplication()
        clips.forEachIndexed { i, p -> ClipFrames.put(p.media[0], frame(i)) }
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

    // ── Blank 65: Clips ──────────────────────────────────────────────────────

    @Test
    fun search_clips_light() =
        captureRoboImage("screenshots/blank65/search_clips_light.png") { Frame(false, clipsState) }

    @Test
    fun search_clips_dark() =
        captureRoboImage("screenshots/blank65/search_clips_dark.png") { Frame(true, clipsState) }

    @Test
    fun search_clips_empty_light() =
        captureRoboImage("screenshots/blank65/search_clips_empty_light.png") {
            Frame(false, SearchViewModel.UiState(tab = SearchTab.CLIPS))
        }

    @Test
    fun search_results_clips_light() =
        captureRoboImage("screenshots/blank65/search_results_clips_light.png") { Frame(false, resultsClipsState) }

    @Test
    fun search_results_people_light() =
        captureRoboImage("screenshots/blank65/search_results_people_light.png") { Frame(false, resultsPeopleState) }
}
