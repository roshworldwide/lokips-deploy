package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.tools.PublishToolContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the "Publish Your AI Innovation" create form (initial
 * Web-Network-Live state, individual account) for side-by-side review.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class PublishToolScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                PublishToolContent(
                    isCompany = false,
                    error = null,
                    isSubmitting = false,
                    bannerUri = null,
                    onPickBanner = {},
                )
            }
        }
    }

    @Test
    fun publishTool_light() = captureRoboImage("screenshots/phase7/publish_tool_light.png") { Frame(false) }

    @Test
    fun publishTool_dark() = captureRoboImage("screenshots/phase7/publish_tool_dark.png") { Frame(true) }
}
