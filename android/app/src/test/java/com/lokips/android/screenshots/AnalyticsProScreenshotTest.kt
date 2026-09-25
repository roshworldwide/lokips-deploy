package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.analytics.AnalyticsProContent
import com.lokips.android.ui.feature.analytics.AnalyticsProViewModel
import com.lokips.android.ui.feature.analytics.QuickActions
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Analytics-Pro dashboard (web-parity, Phase 6). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class AnalyticsProScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                AnalyticsProContent(
                    ui = AnalyticsProViewModel.UiState(
                        loaded = true,
                        name = "Roshan Raj",
                        username = "rosh",
                        totalImpressions = 128_400,
                        totalLikes = 3_200,
                        totalReposts = 540,
                        totalReplies = 890,
                        totalEngagement = 4_630,
                        engagementRate = 3.6,
                        totalSaves = 210,
                        totalPosts = 142,
                        totalTools = 8,
                        followerCount = 2_140,
                        followingCount = 310,
                        codeSnippets = 34,
                        mediaPosts = 51,
                    ),
                    timeRange = 30,
                    onTimeRange = {},
                    onBack = {},
                    onOpenPost = {},
                    quick = QuickActions(),
                )
            }
        }
    }

    @Test
    fun analytics_pro_light() = captureRoboImage("screenshots/phase6/analytics_pro_light.png") { Frame(false) }

    @Test
    fun analytics_pro_dark() = captureRoboImage("screenshots/phase6/analytics_pro_dark.png") { Frame(true) }
}
