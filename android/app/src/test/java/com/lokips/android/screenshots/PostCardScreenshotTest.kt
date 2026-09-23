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
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.feed.PostCardView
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
 * Headless pixel renders of the post card (the most-seen, pixel-parity-critical
 * surface) for side-by-side review against iOS `PostCardView`. No emulator —
 * Roborazzi renders the Composable via Robolectric. Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class PostCardScreenshotTest {

    private val fiveHoursAgo = 1_750_000_000_000L

    private fun post(
        content: String,
        media: List<String> = emptyList(),
        likes: Int = 128,
        reposts: Int = 12,
        comments: Int = 34,
        impressions: Int = 5_400,
        isLiked: Boolean = false,
        isReposted: Boolean = false,
        isSaved: Boolean = false,
    ) = Post(
        id = "p1", userId = "u1", authorName = "Christy Flatley", authorHandle = "christy",
        authorAvatar = null, content = content, media = media,
        mediaType = if (media.isEmpty()) null else PostMediaType.IMAGE,
        hashtags = listOf("SwiftUI", "Android"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = likes, reposts = reposts, comments = comments, shares = 3, impressions = impressions,
        isLiked = isLiked, isReposted = isReposted, isSaved = isSaved,
    )

    @Composable
    private fun Frame(dark: Boolean, content: @Composable () -> Unit) {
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
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) { content() }
            }
        }
    }

    @Test
    fun postCard_light() = captureRoboImage("screenshots/phase1/post_card_light.png") {
        Frame(false) {
            PostCardView(post("Just shipped the new feed for #SwiftUI and #Android — the post card now matches pixel-for-pixel. Huge thanks to @alex_johnson for the thorough review! 🚀"))
        }
    }

    @Test
    fun postCard_dark() = captureRoboImage("screenshots/phase1/post_card_dark.png") {
        Frame(true) {
            PostCardView(post("Dark mode mirrors the web #dark theme exactly — #1D9BF0 brand, X-style dim surfaces. @design looks great.", isLiked = true))
        }
    }

    @Test
    fun postCard_engaged() = captureRoboImage("screenshots/phase1/post_card_engaged.png") {
        Frame(false) {
            PostCardView(post("Liked, reposted and bookmarked — the action bar tints pink, green and blue just like iOS.", likes = 1230, reposts = 412, comments = 89, impressions = 91_500, isLiked = true, isReposted = true, isSaved = true))
        }
    }

    @Test
    fun postCard_withMedia() = captureRoboImage("screenshots/phase1/post_card_media.png") {
        Frame(false) {
            PostCardView(post("New media gallery layout 📸", media = listOf("https://picsum.photos/800/600")))
        }
    }

    @Test
    fun postCard_codeBlock() = captureRoboImage("screenshots/phase1/post_card_code.png") {
        Frame(false) {
            PostCardView(post("Fenced code blocks render in JetBrains Mono on a hover surface:\n```kotlin\nfun greet(name: String) =\n    \"Hello, \$name\"\n```\nClean and tappable."))
        }
    }
}
