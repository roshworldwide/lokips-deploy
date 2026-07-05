package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.auth.LoginContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the sign-in screen (identifier step) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class LoginScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                LoginContent(
                    step = 1,
                    identifier = "christy.flatley@gmail.com",
                    password = "",
                    showPassword = false,
                    displayError = null,
                    isLoading = false,
                    onLeading = {},
                    onIdentifierChange = {},
                    onPasswordChange = {},
                    onTogglePassword = {},
                    onNext = {},
                    onLogin = {},
                    onForgotPassword = {},
                    onSignUp = {},
                    onSocial = {},
                )
            }
        }
    }

    @Test
    fun login_light() = captureRoboImage("screenshots/phase7/login_light.png") { Frame(false) }

    @Test
    fun login_dark() = captureRoboImage("screenshots/phase7/login_dark.png") { Frame(true) }
}
