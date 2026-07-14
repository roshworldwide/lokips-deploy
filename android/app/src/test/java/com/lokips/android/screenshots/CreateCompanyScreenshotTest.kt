package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.companies.CreateCompanyContent
import com.lokips.android.ui.feature.companies.CreateCompanyViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the create-company wizard (step 1 · Basic Information,
 * populated) for side-by-side review. Renders the branding banner + avatar,
 * the step progress header, and the first-step form fields.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CreateCompanyScreenshotTest {

    private val step1 = CreateCompanyViewModel.UiState(
        step = 1,
        name = "Lokips Inc.",
        username = "lokips",
        industry = "Technology",
        size = "11-50 employees",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CreateCompanyContent(ui = step1)
            }
        }
    }

    @Test
    fun createCompany_light() = captureRoboImage("screenshots/phase7/create_company_light.png") { Frame(false) }

    @Test
    fun createCompany_dark() = captureRoboImage("screenshots/phase7/create_company_dark.png") { Frame(true) }
}
