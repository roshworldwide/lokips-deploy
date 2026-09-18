package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.auth.UsernameStatus
import com.lokips.android.ui.feature.companies.CompanyWizardMode
import com.lokips.android.ui.feature.companies.CreateCompanyContent
import com.lokips.android.ui.feature.companies.CreateCompanyViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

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

    private val step1Taken = step1.copy(username = "lokips", usernameStatus = UsernameStatus.TAKEN)

    private val resumed = CreateCompanyViewModel.UiState(
        step = 3,
        mode = CompanyWizardMode.COMPLETE_REGISTRATION,
        name = "Lokips Inc.",
        username = "lokips",
        industry = "Technology",
        size = "11-50 employees",
        tagline = "Where work finds you",
        description = "Lokips is a professional network for builders — jobs, tools, clubs and " +
            "companies in one place.",
        sessionReady = true,
    )

    @Composable
    private fun Frame(dark: Boolean, ui: CreateCompanyViewModel.UiState = step1) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CreateCompanyContent(ui = ui)
            }
        }
    }

    @Test
    fun createCompany_light() = captureRoboImage("screenshots/phase7/create_company_light.png") { Frame(false) }

    @Test
    fun createCompany_dark() = captureRoboImage("screenshots/phase7/create_company_dark.png") { Frame(true) }

    @Test
    fun createCompanyIdTaken_light() =
        captureRoboImage("screenshots/phase7/create_company_id_taken_light.png") { Frame(false, step1Taken) }

    @Test
    fun createCompanyResume_light() =
        captureRoboImage("screenshots/phase7/create_company_resume_light.png") { Frame(false, resumed) }

    @Test
    fun createCompanyResume_dark() =
        captureRoboImage("screenshots/phase7/create_company_resume_dark.png") { Frame(true, resumed) }
}
