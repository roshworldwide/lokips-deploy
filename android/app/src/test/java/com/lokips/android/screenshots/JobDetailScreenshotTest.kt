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
import com.lokips.android.ui.feature.jobs.JobDetailContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Job detail for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class JobDetailScreenshotTest {

    private val job = Job(
        id = "j1", publisherId = "u1", title = "Senior Android Engineer",
        company = "Lokips", location = "Bengaluru, India", mode = JobMode.HYBRID, type = JobType.FULL_TIME,
        salary = "₹40–60L", experience = "5+ years",
        description = "Build the Lokips Android app in Kotlin + Jetpack Compose. You'll own the feed, " +
            "the design system, and the offline-first data layer. We care about pixel parity, clean " +
            "architecture, and shipping fast.",
        skills = listOf("Kotlin", "Jetpack Compose", "Hilt", "Coroutines", "Retrofit"),
        tags = listOf("mobile", "android"), isHot = true, hotUntil = null, createdAt = 1_750_000_000_000L,
    )

    @Composable
    private fun Frame(dark: Boolean, applied: Job? = null) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                JobDetailContent(
                    job = applied ?: job, isPublisher = false, isPromoting = false,
                    onPromote = {}, onViewApplications = {}, onApply = {},
                )
            }
        }
    }

    /** Already applied: a dead status footer, no Apply and (deliberately) no withdraw. */
    private val appliedJob = job.copy(hasApplied = true, applicationStatus = JobApplicationStatus.SHORTLISTED)

    @Test
    fun jobDetail_light() = captureRoboImage("screenshots/phase3/job_detail_light.png") { Frame(false) }

    @Test
    fun jobDetail_dark() = captureRoboImage("screenshots/phase3/job_detail_dark.png") { Frame(true) }

    @Test
    fun jobDetailApplied_light() =
        captureRoboImage("screenshots/phase3/job_detail_applied_light.png") { Frame(false, appliedJob) }

    @Test
    fun jobDetailApplied_dark() =
        captureRoboImage("screenshots/phase3/job_detail_applied_dark.png") { Frame(true, appliedJob) }
}
