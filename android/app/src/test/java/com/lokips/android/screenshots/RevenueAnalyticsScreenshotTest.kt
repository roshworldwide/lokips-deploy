package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.ui.feature.analytics.RevenueAnalyticsContent
import com.lokips.android.ui.feature.analytics.RevenueAnalyticsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Revenue & Analytics earnings dashboard (Overview tab, eligible creator). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class RevenueAnalyticsScreenshotTest {

    private fun uiState() = RevenueAnalyticsViewModel.UiState(
        loaded = true,
        followerCount = 12_400,
        totalImpressions = 2_970_000,
        subscriptionTier = SubscriptionTier.PORTFOLIO,
        video = RevenueAnalyticsViewModel.Category(low = 44_928.0, high = 78_625.0, impressions = 1_850_000, adImpressions = 370_000),
        posts = RevenueAnalyticsViewModel.Category(low = 336.0, high = 560.0, impressions = 1_120_000, adImpressions = 56_000),
        tools = RevenueAnalyticsViewModel.Category(low = 0.0, high = 0.0, impressions = 0, adImpressions = 0),
        videoItems = listOf(
            RevenueAnalyticsViewModel.ContentItem("v1", "Shipping the Android feed in 3 weeks", 940_000),
            RevenueAnalyticsViewModel.ContentItem("v2", "Compose vs SwiftUI: a candid take", 610_000),
        ),
        postItems = listOf(
            RevenueAnalyticsViewModel.ContentItem("p1", "Pixel-parity is a feature, not a chore", 720_000),
            RevenueAnalyticsViewModel.ContentItem("p2", "Dark mode done right", 400_000),
        ),
        totalLow = 45_264.0,
        totalHigh = 79_185.0,
        estimated = 62_224.5,
        canWithdraw = true,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                RevenueAnalyticsContent(
                    ui = uiState(),
                    onBack = {},
                    onOpenPayouts = {},
                    onWithdraw = {},
                )
            }
        }
    }

    @Test
    fun revenue_analytics_light() = captureRoboImage("screenshots/phase7/revenue_analytics_light.png") { Frame(false) }

    @Test
    fun revenue_analytics_dark() = captureRoboImage("screenshots/phase7/revenue_analytics_dark.png") { Frame(true) }
}
