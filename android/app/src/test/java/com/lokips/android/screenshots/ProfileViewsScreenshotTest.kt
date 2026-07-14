package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.ProfileVisit
import com.lokips.android.data.model.UserStub
import com.lokips.android.ui.feature.profile.ProfileViewsContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the "profile views" visitor list (Phase 7) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ProfileViewsScreenshotTest {

    private val now = 1_750_000_000_000L

    private val visits = listOf(
        ProfileVisit(ts = now - 2 * 60_000L, viewer = UserStub("u2", "Alex Johnson", "alexj")),
        ProfileVisit(ts = now - 45 * 60_000L, viewer = UserStub("u3", "Priya Nair", "priyacodes")),
        ProfileVisit(ts = now - 3 * 3_600_000L, viewer = UserStub("u4", "Marcus Lee", "marcusbuilds")),
        ProfileVisit(ts = now - 26 * 3_600_000L, viewer = UserStub("u5", "Sofia Martins", "sofiam")),
        ProfileVisit(ts = now - 4 * 86_400_000L, viewer = UserStub("u6", "Devon Carter", "devon")),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ProfileViewsContent(views = visits, loading = false)
            }
        }
    }

    @Test
    fun profileViews_light() = captureRoboImage("screenshots/phase7/profile_views_light.png") { Frame(false) }

    @Test
    fun profileViews_dark() = captureRoboImage("screenshots/phase7/profile_views_dark.png") { Frame(true) }
}
