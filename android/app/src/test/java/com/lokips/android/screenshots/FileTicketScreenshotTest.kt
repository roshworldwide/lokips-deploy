package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.SupportTicketType
import com.lokips.android.ui.feature.support.FileTicketContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the file-a-ticket form, filled out and ready to send (Phase 7). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class FileTicketScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                FileTicketContent(
                    prefillEmail = "christy.flatley@gmail.com",
                    isSubmitting = false,
                    error = null,
                    onBack = {},
                    onSubmit = { _, _, _ -> },
                    initialType = SupportTicketType.BUG,
                    initialSubject = "Video upload stuck at 90%",
                    initialMessage = "Every time I try to upload a 4K clip the progress bar freezes near the end and never completes. I've tried on both Wi-Fi and cellular data.",
                )
            }
        }
    }

    @Test
    fun file_ticket_light() = captureRoboImage("screenshots/phase7/file_ticket_light.png") { Frame(false) }

    @Test
    fun file_ticket_dark() = captureRoboImage("screenshots/phase7/file_ticket_dark.png") { Frame(true) }
}
