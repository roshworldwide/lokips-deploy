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
import com.lokips.android.data.model.AdCampaignType
import com.lokips.android.data.model.AdGoal
import com.lokips.android.data.model.AdStatus
import com.lokips.android.ui.feature.ads.AdsOfficeContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Ads Office campaign list (populated state) for review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class AdsOfficeScreenshotTest {

    private val now = 1_750_000_000_000L

    private val campaigns = listOf(
        AdCampaign(
            id = "c1", userId = "u1", type = AdCampaignType.SOCIAL_FEED,
            amount = 4_200, durationDays = 7, goal = AdGoal.PROFILE_VISIT,
            status = AdStatus.ACTIVE, createdAt = now - 2 * 3_600_000L,
        ),
        AdCampaign(
            id = "c2", userId = "u1", type = AdCampaignType.WEB_NETWORK,
            subType = "hotspots", amount = 9_800, durationDays = 14,
            goal = AdGoal.WEBSITE_VISIT, websiteUrl = "https://lokips.dev",
            status = AdStatus.ACTIVE, createdAt = now - 26 * 3_600_000L,
        ),
        AdCampaign(
            id = "c3", userId = "u1", type = AdCampaignType.VIDEOS,
            amount = 17_000, durationDays = 3,
            status = AdStatus.PAUSED, createdAt = now - 3 * 24 * 3_600_000L,
        ),
        AdCampaign(
            id = "c4", userId = "u1", type = AdCampaignType.CLUBS,
            amount = 1_600, durationDays = 30, goal = AdGoal.MESSAGE,
            status = AdStatus.DRAFT, createdAt = now - 9 * 24 * 3_600_000L,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                AdsOfficeContent(
                    campaigns = campaigns,
                    isLoading = false,
                    purchasesEnabled = true,
                    onBack = {},
                    onCreateCampaign = {},
                    onOpenCampaignAnalytics = {},
                )
            }
        }
    }

    @Test
    fun ads_office_light() = captureRoboImage("screenshots/phase7/ads_office_light.png") { Frame(false) }

    @Test
    fun ads_office_dark() = captureRoboImage("screenshots/phase7/ads_office_dark.png") { Frame(true) }
}
