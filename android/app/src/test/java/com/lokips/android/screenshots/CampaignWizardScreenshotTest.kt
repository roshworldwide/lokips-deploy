package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.ads.CampaignWizardContent
import com.lokips.android.ui.feature.ads.CampaignWizardViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the ad-campaign creation wizard's initial step — the
 * placement chooser ("Where do you want to advertise?") — for review.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CampaignWizardScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CampaignWizardContent(
                    purchasesEnabled = true,
                    isSubmitting = false,
                    content = CampaignWizardViewModel.ContentState(),
                    currentUserName = "Christy Flatley",
                    currentUserHandle = "christy",
                    currentUserId = "u1",
                    onBack = {},
                    onLoadContent = {},
                    onSubmit = { _, _, _, _, _, _, _, _, _, _, _, _ -> },
                    onLaunched = {},
                )
            }
        }
    }

    @Test
    fun campaign_wizard_light() = captureRoboImage("screenshots/phase7/campaign_wizard_light.png") { Frame(false) }

    @Test
    fun campaign_wizard_dark() = captureRoboImage("screenshots/phase7/campaign_wizard_dark.png") { Frame(true) }
}
