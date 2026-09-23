package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.SupportTicket
import com.lokips.android.data.model.SupportTicketType
import com.lokips.android.ui.feature.support.SupportContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Help & Support hub with a populated ticket list (Phase 7). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class SupportScreenshotTest {

    private val now = 1_750_000_000_000L

    private val tickets = listOf(
        SupportTicket(
            id = "t1",
            type = SupportTicketType.BUG,
            subject = "Video upload stuck at 90%",
            message = "Every time I try to upload a 4K clip the progress bar freezes near the end and never completes. Tried on Wi-Fi and cellular.",
            status = "open",
            createdAt = now - 2 * 60 * 60 * 1000L,
        ),
        SupportTicket(
            id = "t2",
            type = SupportTicketType.BILLING,
            subject = "Charged twice for Portfolio",
            message = "My card shows two identical charges for the Portfolio plan this month. Please refund the duplicate.",
            status = "in_progress",
            createdAt = now - 26 * 60 * 60 * 1000L,
        ),
        SupportTicket(
            id = "t3",
            type = SupportTicketType.ACCOUNT,
            subject = "Can't change my username",
            message = "The username field says it's taken even though the profile doesn't exist. Would love to grab @rosh.",
            status = "resolved",
            createdAt = now - 4 * 24 * 60 * 60 * 1000L,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                SupportContent(
                    tickets = tickets,
                    isLoading = false,
                    onBack = {},
                    onFileTicket = {},
                    onRequestCallback = {},
                )
            }
        }
    }

    @Test
    fun support_light() = captureRoboImage("screenshots/phase7/support_light.png") { Frame(false) }

    @Test
    fun support_dark() = captureRoboImage("screenshots/phase7/support_dark.png") { Frame(true) }
}
