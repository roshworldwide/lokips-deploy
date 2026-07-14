package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.JobCredits
import com.lokips.android.ui.feature.jobs.JobCreditsContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the "✦ Luxury" job-credits store for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class JobCreditsScreenshotTest {

    private val credits = JobCredits(
        hotJobs = 3, hotApps = 5,
        prices = JobCredits.Prices(hotJob = 499, hotApp = 99),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                JobCreditsContent(
                    credits = credits,
                    quantity = 2,
                    purchasingKind = null,
                    onQuantityChange = {},
                    onBuy = {},
                )
            }
        }
    }

    @Test
    fun jobCredits_light() = captureRoboImage("screenshots/phase7/job_credits_light.png") { Frame(false) }

    @Test
    fun jobCredits_dark() = captureRoboImage("screenshots/phase7/job_credits_dark.png") { Frame(true) }
}
