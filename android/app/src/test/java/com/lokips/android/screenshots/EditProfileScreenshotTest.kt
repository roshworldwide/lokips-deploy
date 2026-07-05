package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.profile.EditProfileContent
import com.lokips.android.ui.feature.profile.EditProfileViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the hydrated edit-profile form (Phase 7). Uses the company
 * field set — a fully-populated, launcher-free branch — for side-by-side review.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class EditProfileScreenshotTest {

    private val state = EditProfileViewModel.UiState(
        isCompany = true,
        name = "Lokips Inc.",
        companyName = "Lokips Inc.",
        tagline = "The social network for builders.",
        description = "Lokips is where builders share work, find collaborators, hire, and grow. " +
            "A small team shipping fast across web, iOS, and Android.",
        industry = "Technology",
        companySize = "11-50 employees",
        email = "hello@lokips.com",
        phone = "+91 98765 43210",
        country = "India",
        city = "Bengaluru",
        address = "MG Road, Bengaluru 560001",
        website = "https://lokips.com",
        location = "Bengaluru, India",
        isHiring = true,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                EditProfileContent(ui = state)
            }
        }
    }

    @Test
    fun editProfile_light() = captureRoboImage("screenshots/phase7/edit_profile_light.png") { Frame(false) }

    @Test
    fun editProfile_dark() = captureRoboImage("screenshots/phase7/edit_profile_dark.png") { Frame(true) }
}
