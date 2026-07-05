package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.auth.SignupContent
import com.lokips.android.ui.feature.auth.UsernameStatus
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the create-account wizard (name/email/DOB step) for review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class SignupScreenshotTest {

    private val months = listOf(
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    )
    private val days = (1..31).map { it.toString() }
    private val years = (1925..2025).reversed().map { it.toString() }

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                SignupContent(
                    step = 1,
                    name = "Christy Flatley",
                    email = "christy.flatley@gmail.com",
                    dobMonth = "March",
                    dobDay = "14",
                    dobYear = "1996",
                    username = "",
                    password = "",
                    showPassword = false,
                    stepError = null,
                    dobError = false,
                    usernameStatus = UsernameStatus.IDLE,
                    isLoading = false,
                    serverError = null,
                    months = months,
                    days = days,
                    years = years,
                    onLeading = {},
                    onNameChange = {},
                    onEmailChange = {},
                    onDobMonthChange = {},
                    onDobDayChange = {},
                    onDobYearChange = {},
                    onNext1 = {},
                    onUsernameChange = {},
                    onNext2 = {},
                    onPasswordChange = {},
                    onTogglePassword = {},
                    onCreate = {},
                )
            }
        }
    }

    @Test
    fun signup_light() = captureRoboImage("screenshots/phase7/signup_light.png") { Frame(false) }

    @Test
    fun signup_dark() = captureRoboImage("screenshots/phase7/signup_dark.png") { Frame(true) }
}
