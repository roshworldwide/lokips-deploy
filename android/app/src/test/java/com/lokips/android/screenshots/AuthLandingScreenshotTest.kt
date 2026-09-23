package com.lokips.android.screenshots

import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.auth.AuthLandingScreen
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Full-screen render of the auth landing (VM-free) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class AuthLandingScreenshotTest {

    @Test
    fun authLanding_light() = captureRoboImage("screenshots/phase1/auth_landing_light.png") {
        LokipsTheme(darkTheme = false) {
            AuthLandingScreen(onCreateAccount = {}, onSignIn = {})
        }
    }

    @Test
    fun authLanding_dark() = captureRoboImage("screenshots/phase1/auth_landing_dark.png") {
        LokipsTheme(darkTheme = true) {
            AuthLandingScreen(onCreateAccount = {}, onSignIn = {})
        }
    }
}
