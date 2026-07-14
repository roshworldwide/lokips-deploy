package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.model.JobMode
import com.lokips.android.data.model.JobType
import com.lokips.android.ui.feature.jobs.ManageWorkContent
import com.lokips.android.ui.feature.jobs.ManageWorkViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of "Manage Work" (My Job Posts tab) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ManageWorkScreenshotTest {

    private val myJobs = listOf(
        Job(
            id = "j1", publisherId = "u1", title = "Senior Android Engineer",
            company = "Lokips", location = "Bengaluru, India",
            mode = JobMode.HYBRID, type = JobType.FULL_TIME,
            description = "Own the Lokips Android app in Kotlin + Jetpack Compose.",
            skills = listOf("Kotlin", "Compose"), tags = listOf("mobile"),
            isHot = true, createdAt = 1_750_000_000_000L,
        ),
        Job(
            id = "j2", publisherId = "u1", title = "Product Designer",
            company = "Lokips", location = "Remote",
            mode = JobMode.REMOTE, type = JobType.CONTRACT,
            description = "Design end-to-end flows for a fast-growing product.",
            skills = listOf("Figma"), tags = listOf("design"),
            createdAt = 1_749_500_000_000L,
        ),
    )

    private val appliedJobs = listOf(
        ManageWorkViewModel.AppliedItem(
            jobId = "j9", title = "iOS Engineer", company = "Nimbus Labs",
            status = JobApplicationStatus.SHORTLISTED, appliedAt = 1_749_800_000_000L,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ManageWorkContent(
                    tab = ManageWorkViewModel.Tab.POSTS,
                    myJobs = myJobs,
                    appliedJobs = appliedJobs,
                    isCompany = false,
                    isLoading = false,
                    onBack = {},
                    onSelectTab = {},
                    onOpenApplications = {},
                )
            }
        }
    }

    @Test
    fun manageWork_light() = captureRoboImage("screenshots/phase7/manage_work_light.png") { Frame(false) }

    @Test
    fun manageWork_dark() = captureRoboImage("screenshots/phase7/manage_work_dark.png") { Frame(true) }
}
