package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.auth.ForgotPasswordContent
import com.lokips.android.ui.feature.auth.ForgotPasswordUiState
import com.lokips.android.ui.feature.auth.ResetStep
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the password-reset flow (find-account step) for review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ForgotPasswordScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ForgotPasswordContent(
                    state = ForgotPasswordUiState(step = ResetStep.FIND),
                    identifier = "christy.flatley@gmail.com",
                    code = "",
                    newPassword = "",
                    confirmPassword = "",
                    onIdentifierChange = {},
                    onCodeChange = {},
                    onNewPasswordChange = {},
                    onConfirmPasswordChange = {},
                    onClose = {},
                    onFind = {},
                    onSubmitCode = {},
                    onReset = {},
                )
            }
        }
    }

    @Test
    fun forgot_password_light() = captureRoboImage("screenshots/phase7/forgot_password_light.png") { Frame(false) }

    @Test
    fun forgot_password_dark() = captureRoboImage("screenshots/phase7/forgot_password_dark.png") { Frame(true) }
}
