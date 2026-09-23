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
import com.lokips.android.ui.feature.tools.ToolsListContent
import com.lokips.android.ui.feature.tools.ToolsListViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Services / Web Network marketplace (browse grid). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ToolsListScreenshotTest {

    private fun tool(
        id: String,
        name: String,
        tagline: String,
        category: String,
        publisher: String,
        handle: String,
        likes: Int,
        saves: Int,
        comments: Int,
        isLiked: Boolean = false,
    ) = Tool(
        id = id, ownerId = "u_$id", name = name, slug = id, tagline = tagline,
        description = tagline, category = category, priceInr = 0, isPublished = true,
        createdAt = 1_710_000_000_000L, publisherName = publisher, publisherHandle = handle,
        likes = likes, saves = saves, comments = comments, isLiked = isLiked,
    )

    private val state = ToolsListViewModel.UiState(
        tools = listOf(
            tool("t1", "VoiceForge", "Turn any script into studio-quality speech in 40+ voices.", "Audio", "Christy Flatley", "christy", 1240, 380, 96, isLiked = true),
            tool("t2", "PixelMint", "Generate on-brand marketing images from a single prompt.", "Design", "Marcus Lee", "marcuslee", 842, 210, 54),
            tool("t3", "GhostCoder Pro", "AI pair-programmer that ships PRs, not just snippets.", "Developer", "Priya Nair", "priyanair", 2100, 640, 188),
            tool("t4", "ClipCraft", "Auto-cut long videos into viral shorts with captions.", "Video", "Diego Ramos", "diego", 512, 140, 33),
        ),
        query = "",
        category = "",
        isLoading = false,
        searchSubmitted = false,
    )

    private val categories = listOf("All", "Developer", "Design", "Audio", "Video", "Writing")

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ToolsListContent(ui = state, categories = categories)
            }
        }
    }

    @Test
    fun toolsList_light() = captureRoboImage("screenshots/phase7/tools_list_light.png") { Frame(false) }

    @Test
    fun toolsList_dark() = captureRoboImage("screenshots/phase7/tools_list_dark.png") { Frame(true) }
}
