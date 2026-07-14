package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.tools.EditToolContent
import com.lokips.android.ui.feature.tools.EditToolViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the hydrated Edit Tool form for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class EditToolScreenshotTest {

    private val state = EditToolViewModel.UiState(
        loading = false,
        id = "t1",
        name = "Loki UI Kit",
        description = "A drop-in Compose component library matching the Lokips design system. " +
            "Buttons, cards, fields, avatars and badges — fully themed and dark-mode ready.",
        category = "Developer Tools",
        websiteUrl = "https://lokips.com/loki-ui",
        price = "₹1999",
        tags = "compose, design-system, android",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                EditToolContent(ui = state)
            }
        }
    }

    @Test
    fun editTool_light() = captureRoboImage("screenshots/phase7/edit_tool_light.png") { Frame(false) }

    @Test
    fun editTool_dark() = captureRoboImage("screenshots/phase7/edit_tool_dark.png") { Frame(true) }
}
