package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.LokipsService
import com.lokips.android.ui.feature.services.ServicesListContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the bookable-services catalog (web `Services.tsx`) for
 * side-by-side review. Uses the real [LokipsService.all] client catalog so the
 * card list, prices and CTAs match the shipping screen.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ServicesListScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ServicesListContent(services = LokipsService.all)
            }
        }
    }

    @Test
    fun services_list_light() = captureRoboImage("screenshots/phase7/services_list_light.png") { Frame(false) }

    @Test
    fun services_list_dark() = captureRoboImage("screenshots/phase7/services_list_dark.png") { Frame(true) }
}
