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
import com.lokips.android.ui.feature.videos.VideoReel
import com.lokips.android.ui.feature.videos.VideosContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the vertical Videos / Reels player (populated state) for
 * side-by-side review against iOS `VideosView`. The real ExoPlayer surface is
 * skipped under `LocalInspectionMode`, so only the reel chrome (rail, author,
 * caption, follow, View Post) renders over a black poster surface — no emulator.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class VideosScreenshotTest {

    private val reels = listOf(
        VideoReel(
            id = "post-42", authorId = "u-sarah", authorName = "Sarah Chen", authorHandle = "sarahchen",
            authorAvatar = null, video = "https://cdn.lokips.com/reels/ai-demo.mp4", thumbnail = null,
            caption = "Check out our new AI model in action — real-time object detection running at 60fps. 🚀 #ML #Android",
            likes = 12_400, reposts = 890, comments = 1_203, liked = true, reposted = false, postId = "post-42",
        ),
        VideoReel(
            id = "reel-2", authorId = "demo-marcuslee", authorName = "Marcus Lee", authorHandle = "marcuslee",
            authorAvatar = null, video = "https://cdn.lokips.com/reels/dashboard.mp4", thumbnail = null,
            caption = "Built this dashboard in 2 hours using our new component library. What do you think?",
            likes = 1_203, reposts = 210, comments = 88, liked = false, reposted = true, postId = null,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean, shown: List<VideoReel> = reels) {
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(LocalInspectionMode provides true) {
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                    VideosContent(
                        reels = shown,
                        muted = true,
                        followed = emptySet(),
                        currentUserId = "viewer-1",
                        onBack = {},
                        onToggleMute = {},
                        onToggleLike = {},
                        onToggleRepost = {},
                        onViewPost = {},
                        onComments = {},
                        onFollow = {},
                        onOpenProfile = {},
                        onShare = {},
                    )
                }
            }
        }
    }

    @Test
    fun videos_light() = captureRoboImage("screenshots/phase7/videos_reel_light.png") { Frame(false) }

    @Test
    fun videos_dark() = captureRoboImage("screenshots/phase7/videos_reel_dark.png") { Frame(true) }

    /** Blank 65 A1: the empty state says Clips. */
    @Test
    fun clips_empty() = captureRoboImage("screenshots/blank65/clips_empty.png") { Frame(false, emptyList()) }
}
