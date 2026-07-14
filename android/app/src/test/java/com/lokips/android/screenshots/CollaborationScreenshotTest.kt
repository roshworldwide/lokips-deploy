package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.ToolCollaborator
import com.lokips.android.data.model.ToolVersion
import com.lokips.android.ui.feature.tools.CollaborationContent
import com.lokips.android.ui.feature.tools.CollaborationViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the collaboration project-management page (owner view). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CollaborationScreenshotTest {

    private val tool = Tool(
        id = "t1", ownerId = "me", name = "Loki UI Kit", slug = "loki-ui-kit",
        tagline = "A drop-in Compose component library for the Lokips design system.",
        description = "Themed buttons, cards, fields and avatars — dark-mode ready.",
        category = "Developer", priceInr = 1999, isPublished = true,
        createdAt = 1_710_000_000_000L, publisherName = "Christy Flatley",
        publisherHandle = "christy", likes = 342, saves = 128, comments = 24,
    )

    private val state = CollaborationViewModel.UiState(
        tool = tool,
        collaborators = listOf(
            ToolCollaborator(requestId = "r1", userId = "u2", userName = "Marcus Lee", userHandle = "marcuslee"),
            ToolCollaborator(requestId = "r2", userId = "u3", userName = "Priya Nair", userHandle = "priyanair"),
        ),
        versionsByUser = mapOf(
            "u2" to listOf(
                ToolVersion(
                    id = "v1", toolId = "t1", uploaderId = "u2", version = "1.2",
                    notes = "Reworked button variants + dark-mode previews",
                    status = "pending", createdAt = 1_710_500_000_000L,
                ),
            ),
        ),
        mainVersion = "1.3",
        isOwner = true,
        currentUserId = "me",
        isLoading = false,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CollaborationContent(ui = state, onBack = {}, onComingSoon = {})
            }
        }
    }

    @Test
    fun collaboration_light() = captureRoboImage("screenshots/phase7/collaboration_light.png") { Frame(false) }

    @Test
    fun collaboration_dark() = captureRoboImage("screenshots/phase7/collaboration_dark.png") { Frame(true) }
}
