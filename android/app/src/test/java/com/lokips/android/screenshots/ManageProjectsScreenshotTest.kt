package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.MyCollaborations
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.ToolCollaborator
import com.lokips.android.ui.feature.tools.ManageProjectsContent
import com.lokips.android.ui.feature.tools.ManageProjectsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the owner Manage Projects dashboard (Web Network tab). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ManageProjectsScreenshotTest {

    private fun tool(id: String, name: String, description: String, category: String, likes: Int, comments: Int) = Tool(
        id = id, ownerId = "me", name = name, slug = id, tagline = description,
        description = description, category = category, priceInr = 0, isPublished = true,
        createdAt = 1_710_000_000_000L, publisherName = "You", publisherHandle = "you",
        likes = likes, saves = 0, comments = comments,
    )

    private val liveTools = listOf(
        tool("t1", "VoiceForge", "Turn any script into studio-quality speech in 40+ voices.", "Audio", 1240, 96),
        tool("t2", "PixelMint", "Generate on-brand marketing images from a single prompt.", "Design", 842, 54),
    )

    private val state = ManageProjectsViewModel.UiState(
        // tab defaults to ManageTab.LIVE — the Web Network dashboard.
        myTools = liveTools,
        collabs = MyCollaborations(
            incoming = emptyList(),
            collaborating = emptyList(),
            collaboratorsByTool = mapOf(
                "t1" to listOf(
                    ToolCollaborator(requestId = "r1", userId = "u2", userName = "Marcus Lee", userHandle = "marcuslee"),
                    ToolCollaborator(requestId = "r2", userId = "u3", userName = "Priya Nair", userHandle = "priyanair"),
                ),
            ),
        ),
        isLoading = false,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ManageProjectsContent(ui = state)
            }
        }
    }

    @Test
    fun manageProjects_light() = captureRoboImage("screenshots/phase7/manage_projects_light.png") { Frame(false) }

    @Test
    fun manageProjects_dark() = captureRoboImage("screenshots/phase7/manage_projects_dark.png") { Frame(true) }
}
