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
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.model.SearchClub
import com.lokips.android.data.model.SearchJob
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.SearchTool
import com.lokips.android.data.model.SubscriptionTier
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
import com.lokips.android.ui.feature.search.SearchFilter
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
 * Headless render of the Search section in its populated `All` state — people,
 * posts, a matched hashtag, Web Network tools, clubs and Work rows — for
 * side-by-side review against iOS `SearchView`. No emulator: Roborazzi renders
 * [SearchContent] via Robolectric. Run: `./gradlew recordRoborazziDebug`.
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

    private fun post(id: String, content: String, likes: Int, comments: Int) = Post(
        id = id, userId = "u1", authorName = "Christy Flatley", authorHandle = "christy",
        authorAvatar = null, content = content, media = emptyList(), mediaType = null,
        hashtags = listOf("design"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = likes, reposts = 12, comments = comments, shares = 3, impressions = 5_400,
    )

    private val results = SearchResults(
        users = listOf(
            user("u1", "Alex Johnson", "alexj", "Product designer crafting delightful interfaces. Coffee, code and clean type.", 18_400, verified = true),
            user("u2", "Priya Menon", "priyam", "Design systems lead. Building the future of accessible UI.", 9_820),
        ),
        posts = listOf(
            post("p1", "Just rebuilt our design language from scratch — new spacing scale, tokens and a fresh type ramp. #design", 1_230, 89),
            post("p2", "Hot take: good #design is invisible. If people notice the interface, we did something wrong.", 412, 34),
        ),
        hashtag = "#design",
        tools = listOf(
            SearchTool(id = "t1", name = "Figma AI", tagline = "Generate layouts and variants straight from a prompt."),
            SearchTool(id = "t2", name = "Framer", tagline = "Ship responsive sites without touching code."),
        ),
        clubs = listOf(
            SearchClub(id = "c1", name = "Product Design Guild", description = "12.4k designers sharing critique, jobs and resources."),
        ),
        jobs = listOf(
            SearchJob(id = "j1", title = "Senior Product Designer", company = "Lokips", location = "Remote"),
            SearchJob(id = "j2", title = "UX Researcher", company = "Northwind", location = "Bengaluru"),
        ),
    )

    private val uiState = SearchViewModel.UiState(
        query = "design",
        scope = SearchScope.ALL,
        filter = SearchFilter.TOP,
        results = results,
        isSearching = false,
        followState = mapOf("u2" to true),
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
                    SearchContent(
                        ui = uiState,
                        onOpenDrawer = {},
                        onQueryChange = {},
                        onSubmit = {},
                        onClear = {},
                        onVoice = {},
                        onSelectScope = {},
                        onTapRecent = {},
                        onRemoveRecent = {},
                        onClearRecents = {},
                        onSelectFilter = {},
                        onToggleFollow = {},
                        onOpenPost = {},
                        onOpenProfile = {},
                        onOpenHashtag = {},
                        cachePosts = {},
                    )
                }
            }
        }
    }

    @Test
    fun search_light() = captureRoboImage("screenshots/phase7/search_light.png") { Frame(false) }

    @Test
    fun search_dark() = captureRoboImage("screenshots/phase7/search_dark.png") { Frame(true) }
}
