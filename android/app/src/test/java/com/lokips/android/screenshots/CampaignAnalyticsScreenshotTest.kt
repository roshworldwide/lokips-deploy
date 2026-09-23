package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.AdCampaign
import com.lokips.android.data.model.AdCampaignSummary
import com.lokips.android.data.model.AdCampaignType
import com.lokips.android.data.model.AdGoal
import com.lokips.android.data.model.AdStatus
import com.lokips.android.ui.feature.ads.CampaignAnalyticsContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of a single campaign's analytics roll-up (loaded state) for review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CampaignAnalyticsScreenshotTest {

    private val campaign = AdCampaign(
        id = "c1", userId = "u1", type = AdCampaignType.SOCIAL_FEED,
        amount = 4_200, durationDays = 7, goal = AdGoal.PROFILE_VISIT,
        status = AdStatus.ACTIVE, createdAt = 1_750_000_000_000L,
    )

    private val summary = AdCampaignSummary(impressions = 128_400, clicks = 3_120, ctr = 0.024)

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CampaignAnalyticsContent(
                    campaign = campaign,
                    summary = summary,
                    status = AdStatus.ACTIVE,
                    isUpdating = false,
                    isLoading = false,
                    onBack = {},
                    onChangeStatus = {},
                )
            }
        }
    }

    @Test
    fun campaign_analytics_light() = captureRoboImage("screenshots/phase7/campaign_analytics_light.png") { Frame(false) }

    @Test
    fun campaign_analytics_dark() = captureRoboImage("screenshots/phase7/campaign_analytics_dark.png") { Frame(true) }
}
