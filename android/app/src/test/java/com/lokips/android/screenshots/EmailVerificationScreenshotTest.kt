package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.auth.EmailVerificationContent
import com.lokips.android.ui.feature.auth.EmailVerificationUiState
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the post-signup email-verification (OTP) gate for review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class EmailVerificationScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                EmailVerificationContent(
                    state = EmailVerificationUiState(code = "0724", resendCooldown = 24),
                    maskedEmail = "ch*****@gmail.com",
                    onCodeChange = {},
                    onComplete = {},
                    onResend = {},
                    onGoBack = {},
                )
            }
        }
    }

    @Test
    fun email_verification_light() = captureRoboImage("screenshots/phase7/email_verification_light.png") { Frame(false) }

    @Test
    fun email_verification_dark() = captureRoboImage("screenshots/phase7/email_verification_dark.png") { Frame(true) }
}
