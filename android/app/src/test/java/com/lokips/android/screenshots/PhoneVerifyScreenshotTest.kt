package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.core.common.PhoneCountry
import com.lokips.android.ui.feature.auth.PhoneVerifyContent
import com.lokips.android.ui.feature.auth.PhoneVerifyUiState
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the phone-verification gate (enter-number step) for review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class PhoneVerifyScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                PhoneVerifyContent(
                    state = PhoneVerifyUiState(),
                    country = PhoneCountry.india,
                    local = "9876543210",
                    otp = "",
                    onCountrySelect = {},
                    onLocalChange = {},
                    onOtpChange = {},
                    onSend = { _, _ -> },
                    onVerify = { _, _ -> },
                    onChangeNumber = {},
                )
            }
        }
    }

    @Test
    fun phone_verify_light() = captureRoboImage("screenshots/phase7/phone_verify_light.png") { Frame(false) }

    @Test
    fun phone_verify_dark() = captureRoboImage("screenshots/phase7/phone_verify_dark.png") { Frame(true) }
}
