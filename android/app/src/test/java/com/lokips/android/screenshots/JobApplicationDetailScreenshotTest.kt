package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.JobApplicationRow
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.ui.feature.jobs.JobApplicationDetail
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the application detail — the sheet a publisher gets when
 * tapping a row in the applications inbox. Shows every submitted answer plus the
 * "View profile" secondary action and the decision controls.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class JobApplicationDetailScreenshotTest {

    private val application = JobApplicationRow(
        applicantId = "a1", name = "Priya Nair", username = "priyanair", avatar = null,
        status = JobApplicationStatus.PENDING, isHot = true,
        coverNote = "I've shipped three Compose apps with 1M+ installs and led the design-system work " +
            "on two of them. Happy to share the code review process I introduced there.",
        appliedAt = 1_750_000_000_000L,
        email = "priya.nair@example.com",
        phone = "+91 98765 43210",
        currentRole = "Senior Android Engineer at Swiggy",
        experience = "5-6 years",
        expectedSalary = "₹48L/yr",
        noticePeriod = "30 days",
        whyInterested = "Lokips is the rare product that treats mobile as a first-class surface, " +
            "and I want to own an app end to end again.",
        applicantTagline = "Android · Compose · design systems",
        applicantLocation = "Bengaluru, India",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background).padding(top = 16.dp)) {
                JobApplicationDetail(
                    app = application,
                    updating = false,
                    actionsEnabled = true,
                    onOpenProfile = {},
                    onSetStatus = {},
                )
            }
        }
    }

    @Test
    fun jobApplicationDetail_light() =
        captureRoboImage("screenshots/phase7/job_application_detail_light.png") { Frame(false) }

    @Test
    fun jobApplicationDetail_dark() =
        captureRoboImage("screenshots/phase7/job_application_detail_dark.png") { Frame(true) }
}
