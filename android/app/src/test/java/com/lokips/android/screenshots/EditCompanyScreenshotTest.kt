package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.companies.EditCompanyContent
import com.lokips.android.ui.feature.companies.EditCompanyViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the hydrated edit-company form for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class EditCompanyScreenshotTest {

    private val state = EditCompanyViewModel.UiState(
        companyId = "co1",
        hydrated = true,
        name = "Lokips Inc.",
        industry = "Technology",
        size = "11–50 employees",
        country = "India",
        city = "Bengaluru",
        address = "MG Road, Bengaluru 560001",
        tagline = "Building the social network for builders.",
        description = "Lokips is where builders share work, find collaborators, hire, and grow. " +
            "A small team shipping fast across web, iOS, and Android.",
        website = "https://lokips.com",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                EditCompanyContent(ui = state)
            }
        }
    }

    @Test
    fun editCompany_light() = captureRoboImage("screenshots/phase7/edit_company_light.png") { Frame(false) }

    @Test
    fun editCompany_dark() = captureRoboImage("screenshots/phase7/edit_company_dark.png") { Frame(true) }
}
