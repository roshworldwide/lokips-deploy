package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the tier insignia at the sizes it actually appears —
 * feed rows (16dp) through profile (40/96dp). Proves the Canvas paths were
 * transcribed correctly from the design; a mis-scaled path compiles fine and
 * renders blank.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class SubscriptionBadgeScreenshotTest {

    @Test
    fun tierInsignia_bothColourways_atEverySize() {
        captureRoboImage("build/outputs/roborazzi/subscription-badge.png") {
            LokipsTheme {
                Column(
                    modifier = Modifier.background(Color.White).padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp),
                ) {
                    for (tier in listOf(SubscriptionTier.BUREAUCRAT, SubscriptionTier.PORTFOLIO)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            for (dp in listOf(96, 40, 28, 20, 16)) {
                                SubscriptionBadge(tier = tier, size = dp.dp)
                            }
                        }
                    }
                }
            }
        }
    }
}
