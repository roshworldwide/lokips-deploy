package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.InnovationAuthor
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.ui.feature.innovation.InnovationContent
import com.lokips.android.ui.feature.innovation.InnovationViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the Innovation ideas marketplace (`InnovationContent`) with
 * a populated feed — mirrors iOS `InnovationView` for side-by-side review.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class InnovationScreenshotTest {

    private val now = 1_750_000_000_000L

    private fun idea(
        id: String,
        name: String,
        username: String,
        title: String,
        body: String,
        tags: List<String>,
        minutesAgo: Long,
        isSaved: Boolean = false,
    ) = InnovationIdea(
        id = id,
        title = title,
        body = body,
        tags = tags,
        createdAt = now - minutesAgo * 60_000L,
        isSaved = isSaved,
        author = InnovationAuthor(id = "$id-author", name = name, username = username),
    )

    private val state = InnovationViewModel.UiState(
        ideas = listOf(
            idea(
                id = "i1",
                name = "Priya Nair",
                username = "priyabuilds",
                title = "AI copilot for neighbourhood repair crews",
                body = "Can we match burst-pipe emergencies to the nearest available plumber in under 5 minutes using live availability + traffic? Prototype routes 3x faster than the call-centre flow.",
                tags = listOf("AI", "LocalServices", "Logistics"),
                minutesAgo = 12,
                isSaved = true,
            ),
            idea(
                id = "i2",
                name = "Marcus Bello",
                username = "marcusb",
                title = "Carbon-negative packaging from mushroom mycelium",
                body = "Grows in 7 days, composts in 30, and costs less than moulded pulp at scale. Looking for a pilot partner shipping fragile goods.",
                tags = listOf("Sustainability", "Materials"),
                minutesAgo = 47,
            ),
            idea(
                id = "i3",
                name = "Sofia Reyes",
                username = "sofiar",
                title = "Micro-grants for first-time makers",
                body = "A 60-second application, community voting, and same-week payouts. Can we fund 100 side-projects a month?",
                tags = listOf("Community", "Fintech"),
                minutesAgo = 180,
            ),
        ),
        query = "",
        isLoading = false,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                InnovationContent(
                    ui = state,
                    currentUserId = "viewer-me",
                    onBack = {},
                    onQueryChange = {},
                    onShareIdea = {},
                    onToggleSave = {},
                    onOpenProfile = {},
                    onSendMessage = {},
                )
            }
        }
    }

    @Test
    fun innovation_light() = captureRoboImage("screenshots/phase7/innovation_light.png") { Frame(false) }

    @Test
    fun innovation_dark() = captureRoboImage("screenshots/phase7/innovation_dark.png") { Frame(true) }
}
