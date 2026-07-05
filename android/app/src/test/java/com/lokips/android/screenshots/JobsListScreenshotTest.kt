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
import com.lokips.android.data.model.JobMode
import com.lokips.android.data.model.JobType
import com.lokips.android.ui.feature.jobs.JobsListContent
import com.lokips.android.ui.feature.jobs.JobsListViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Jobs (Work) list for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class JobsListScreenshotTest {

    private val jobs = listOf(
        Job(
            id = "j1", publisherId = "u1", title = "Senior Android Engineer",
            company = "Lokips", location = "Bengaluru, India",
            mode = JobMode.HYBRID, type = JobType.FULL_TIME, salary = "₹40–60L/yr", experience = "5+ years",
            description = "Own the Lokips Android app in Kotlin + Jetpack Compose — feed, design system, " +
                "and the offline-first data layer. We care about pixel parity and shipping fast.",
            skills = listOf("Kotlin", "Compose", "Hilt"),
            tags = listOf("mobile", "android", "compose", "kotlin", "remote-friendly"),
            isHot = true, createdAt = 1_750_000_000_000L,
        ),
        Job(
            id = "j2", publisherId = "u2", title = "Product Designer",
            company = "Nimbus Labs", location = "Remote",
            mode = JobMode.REMOTE, type = JobType.CONTRACT, salary = "₹18–24L/yr",
            description = "Design end-to-end flows for a fast-growing fintech product. Figma, prototyping, " +
                "and a strong systems mindset.",
            skills = listOf("Figma", "Prototyping"),
            tags = listOf("design", "figma", "ux"),
            createdAt = 1_749_500_000_000L,
        ),
        Job(
            id = "j3", publisherId = "u3", title = "Backend Engineer (Node.js)",
            company = "Fern & Co", location = "Pune, India",
            mode = JobMode.ONSITE, type = JobType.FULL_TIME, salary = "₹28–38L/yr",
            description = "Build resilient APIs and data pipelines that power millions of requests a day.",
            skills = listOf("Node.js", "PostgreSQL", "Redis"),
            tags = listOf("backend", "node", "postgres"),
            createdAt = 1_749_000_000_000L,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                JobsListContent(
                    ui = JobsListViewModel.UiState(jobs = jobs, isCompany = false),
                    onQueryChange = {},
                    onClearFilters = {},
                    onToggleHot = {},
                    onToggleMode = {},
                    onToggleType = {},
                    onOpenDrawer = {},
                    onPostJob = {},
                    onOpenCredits = {},
                    onOpenManage = {},
                    onOpenJob = {},
                    onApply = {},
                )
            }
        }
    }

    @Test
    fun jobsList_light() = captureRoboImage("screenshots/phase7/jobs_list_light.png") { Frame(false) }

    @Test
    fun jobsList_dark() = captureRoboImage("screenshots/phase7/jobs_list_dark.png") { Frame(true) }
}
