package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalInspectionMode
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.app.NavDrawer
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The side drawer (Blank 65 A1 + D): the "Clips" row, with the same
 * circle-play icon as the Social bottom bar's Clips (compare with
 * `blank65/feed_new_posts_light.png`).
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class NavDrawerScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(
                LocalToastController provides ToastController(),
                LocalInspectionMode provides true,
            ) {
                // The scrim the drawer slides over.
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.32f))) {
                    NavDrawer(
                        userName = "Bapu Rao",
                        userHandle = "bapu",
                        userAvatar = null,
                        onNavigate = {},
                        onSignOut = {},
                        onClose = {},
                    )
                }
            }
        }
    }

    @Test
    fun drawer_light() = captureRoboImage("screenshots/blank65/drawer_light.png") { Frame(false) }

    @Test
    fun drawer_dark() = captureRoboImage("screenshots/blank65/drawer_dark.png") { Frame(true) }
}
