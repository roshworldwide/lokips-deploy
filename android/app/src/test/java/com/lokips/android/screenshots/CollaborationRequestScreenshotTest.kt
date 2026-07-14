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
import com.lokips.android.ui.feature.tools.CollaborationRequestContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the "Collaborate" request sheet (populated message). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CollaborationRequestScreenshotTest {

    private val tool = Tool(
        id = "t1", ownerId = "u1", name = "Loki UI Kit", slug = "loki-ui-kit",
        tagline = "A drop-in Compose component library matching the Lokips design system.",
        description = "Themed buttons, cards, fields and avatars.",
        category = "Developer", priceInr = 1999, isPublished = true,
        createdAt = 1_710_000_000_000L, publisherName = "Christy Flatley",
        publisherHandle = "christy", likes = 342, saves = 128, comments = 24,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CollaborationRequestContent(
                    tool = tool,
                    message = "I've shipped three Compose libraries and would love to help modularize the " +
                        "button variants and add dark-mode previews. Happy to start on the fields next.",
                    onMessageChange = {},
                    isSubmitting = false,
                    error = null,
                    onCancel = {},
                    onSend = {},
                )
            }
        }
    }

    @Test
    fun collaborationRequest_light() = captureRoboImage("screenshots/phase7/collaboration_request_light.png") { Frame(false) }

    @Test
    fun collaborationRequest_dark() = captureRoboImage("screenshots/phase7/collaboration_request_dark.png") { Frame(true) }
}
