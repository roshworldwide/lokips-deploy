package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.PremiumStatus
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.ui.feature.premium.PremiumContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the Premium tier table for side-by-side review — shown in
 * the v1 read-only state (purchasesEnabled = false, App/Play 3.1.1), which still
 * displays the current tier and the tier comparison.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class PremiumScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                PremiumContent(
                    status = PremiumStatus(tier = SubscriptionTier.PORTFOLIO),
                    purchasesEnabled = false,
                    onSubscribe = { _, _, _ -> },
                    onCancel = {},
                )
            }
        }
    }

    @Test
    fun premium_light() = captureRoboImage("screenshots/phase4/premium_light.png") { Frame(false) }

    @Test
    fun premium_dark() = captureRoboImage("screenshots/phase4/premium_dark.png") { Frame(true) }
}
