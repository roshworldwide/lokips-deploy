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
import com.lokips.android.ui.feature.jobs.ApplyJobContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the apply-to-job form (sheet body) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ApplyJobScreenshotTest {

    private val credits = JobCredits(
        hotJobs = 2, hotApps = 3,
        prices = JobCredits.Prices(hotJob = 499, hotApp = 99),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ApplyJobContent(
                    name = "Aarav Sharma",
                    email = "aarav.sharma@example.com",
                    credits = credits,
                    isSubmitting = false,
                    error = null,
                    onCancel = {},
                    onSubmit = { _, _ -> },
                    onOpenCredits = {},
                )
            }
        }
    }

    @Test
    fun applyJob_light() = captureRoboImage("screenshots/phase7/apply_job_light.png") { Frame(false) }

    @Test
    fun applyJob_dark() = captureRoboImage("screenshots/phase7/apply_job_dark.png") { Frame(true) }
}
