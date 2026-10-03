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
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionTopicRef
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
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
import com.lokips.android.ui.feature.saved.SavedContent
import com.lokips.android.ui.feature.saved.SavedTab
import com.lokips.android.ui.feature.saved.SavedViewModel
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
 * Headless render of the Saved bookmarks screen (Posts tab, populated) for
 * side-by-side review against iOS `SavedView`. Roborazzi renders the Composable
 * via Robolectric — no emulator. Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class SavedScreenshotTest {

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
        authorAvatar = null, content = content, media = emptyList(),
        mediaType = null, hashtags = listOf("SwiftUI", "Android"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = likes, reposts = reposts, comments = comments, shares = 3, impressions = impressions,
        isLiked = false, isReposted = false, isSaved = true,
    )

    private val savedPosts = listOf(
        post(
            "p1", "Christy Flatley", "christy",
            "Bookmarked this thread on Compose performance — the recomposition tips finally clicked. Saving it so I can come back before the next refactor. 🚀",
            likes = 1284, reposts = 96, comments = 143, impressions = 91_500,
        ),
        post(
            "p2", "Alex Johnson", "alex_johnson",
            "Great breakdown of pixel-parity between the web feed and the Android port. #SwiftUI #Android — worth re-reading.",
            likes = 342, reposts = 41, comments = 27, impressions = 12_400,
        ),
        post(
            "p3", "Priya Nair", "priyacodes",
            "Keeping this one: a clean approach to caching saved posts into a single source of truth so engagement stays live across screens.",
            likes = 87, reposts = 8, comments = 12, impressions = 3_900,
        ),
    )

    private val now = System.currentTimeMillis()

    private val savedTopics = listOf(
        LTopic(
            id = "t1", slug = "diwali2026", name = "L.diwali2026",
            description = "Diwali plans, family drama, sweet recipes, or fireworks debate — whatever's on your mind this festival season.",
            createdAt = now - 5 * 86_400_000L, opinionCount = 89, views = 6_401, creatorHandle = "diya", isSaved = true,
        ),
        LTopic(
            id = "t2", slug = "workfromhome", name = "L.workfromhome",
            description = "Is WFH still a thing in your company? Are they forcing you back? How's the fight going?",
            createdAt = now - 7 * 86_400_000L, opinionCount = 512, views = 22_151, creatorHandle = "kabir", isSaved = true,
        ),
    )

    private val savedOpinions = listOf(
        Opinion(
            id = "o1", topicId = "t3", authorOpinionId = "opnionG4M8Q1",
            text = "You tell us to move out and be independent, then act shocked that rent is the whole salary.",
            avatarSeed = "g-rent", upvotes = 640, downvotes = 20, views = 24_080, createdAt = now - 3 * 3_600_000L,
            myVote = "up", isSaved = true,
            topic = OpinionTopicRef("t3", "genzvoice", "L.genzvoice", "What do people over 30 not understand about our generation?"),
        ),
        Opinion(
            id = "o2", topicId = "t1", authorOpinionId = "opnionK9J2V6",
            text = "Mom's kaju katli recipe just hits different. No shop can match it.",
            avatarSeed = "w-katli", upvotes = 145, downvotes = 3, views = 5_102, createdAt = now - 3_600_000L,
            isSaved = true,
            topic = OpinionTopicRef("t1", "diwali2026", "L.diwali2026", "Diwali plans"),
        ),
    )

    @Composable
    private fun Frame(dark: Boolean, ui: SavedViewModel.UiState = SavedViewModel.UiState(tab = SavedTab.POSTS, posts = savedPosts)) {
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
                    SavedContent(
                        ui = ui,
                        onBack = {},
                        onSelectTab = {},
                        onOpenPost = {},
                        onOpenTool = {},
                        onOpenProfile = {},
                        onOpenHashtag = {},
                    )
                }
            }
        }
    }

    @Test
    fun saved_light() = captureRoboImage("screenshots/phase7/saved_light.png") { Frame(false) }

    @Test
    fun saved_dark() = captureRoboImage("screenshots/phase7/saved_dark.png") { Frame(true) }

    // ── Blank 65 C4: Saved → Opinions ────────────────────────────────────────

    private val opinionsTab = SavedViewModel.UiState(tab = SavedTab.OPINIONS, savedTopics = savedTopics, savedOpinions = savedOpinions)

    @Test
    fun saved_opinions_light() = captureRoboImage("screenshots/blank65/saved_opinions_light.png") { Frame(false, opinionsTab) }

    @Test
    fun saved_opinions_dark() = captureRoboImage("screenshots/blank65/saved_opinions_dark.png") { Frame(true, opinionsTab) }

    @Test
    fun saved_opinions_empty_light() = captureRoboImage("screenshots/blank65/saved_opinions_empty_light.png") {
        Frame(false, SavedViewModel.UiState(tab = SavedTab.OPINIONS))
    }
}
