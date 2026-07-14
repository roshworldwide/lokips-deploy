package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.JobApplicationRow
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.ui.feature.jobs.JobApplicationsContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the publisher's applications inbox for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class JobApplicationsScreenshotTest {

    private val applications = listOf(
        JobApplicationRow(
            applicantId = "a1", name = "Priya Nair", username = "priyanair", avatar = null,
            status = JobApplicationStatus.SHORTLISTED, isHot = true,
            coverNote = "5 years of Compose + Kotlin. I've shipped three apps with 1M+ installs and " +
                "love pixel-perfect UI work — this role is a dream fit.",
            appliedAt = 1_750_000_000_000L,
        ),
        JobApplicationRow(
            applicantId = "a2", name = "Rahul Mehta", username = "rahulm", avatar = null,
            status = JobApplicationStatus.PENDING, isHot = false,
            coverNote = "Backend-leaning full-stack engineer. Happy to pair on the offline-first layer.",
            appliedAt = 1_749_800_000_000L,
        ),
        JobApplicationRow(
            applicantId = "a3", name = "Sana Iqbal", username = "sana.iqbal", avatar = null,
            status = JobApplicationStatus.ACCEPTED, isHot = false,
            coverNote = "Design-systems specialist — excited to bring parity across web and mobile.",
            appliedAt = 1_749_400_000_000L,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                JobApplicationsContent(
                    applications = applications,
                    isLoading = false,
                    updating = null,
                    onBack = {},
                    onAskAi = {},
                    onOpenProfile = {},
                    onSetStatus = { _, _ -> },
                )
            }
        }
    }

    @Test
    fun jobApplications_light() = captureRoboImage("screenshots/phase7/job_applications_light.png") { Frame(false) }

    @Test
    fun jobApplications_dark() = captureRoboImage("screenshots/phase7/job_applications_dark.png") { Frame(true) }
}
