package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.support.RequestCallbackContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the request-a-callback form for an eligible subscriber (Phase 7). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class RequestCallbackScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                RequestCallbackContent(
                    prefillName = "Christy Flatley",
                    prefillPhone = "+1 (415) 555-0132",
                    eligible = true,
                    isSubmitting = false,
                    error = null,
                    onBack = {},
                    onSubmit = { _, _, _ -> },
                    initialNote = "Would prefer a call after 3pm PT about migrating my Portfolio subscription to annual billing.",
                )
            }
        }
    }

    @Test
    fun request_callback_light() = captureRoboImage("screenshots/phase7/request_callback_light.png") { Frame(false) }

    @Test
    fun request_callback_dark() = captureRoboImage("screenshots/phase7/request_callback_dark.png") { Frame(true) }
}
