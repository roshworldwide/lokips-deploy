package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Company
import com.lokips.android.ui.feature.companies.CompanyProfileContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Company profile for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CompanyProfileScreenshotTest {

    private val company = Company(
        id = "co1", ownerId = "u1", name = "Lokips Inc.",
        industry = "Technology", size = "11–50", country = "India", city = "Bengaluru",
        address = "MG Road, Bengaluru", tagline = "Building the social network for builders.",
        description = "Lokips is where builders share work, find collaborators, hire, and grow. " +
            "We're a small team shipping fast across web, iOS, and Android.",
        website = "https://lokips.com", avatar = null, banner = null, createdAt = 1_710_000_000_000L,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CompanyProfileContent(company = company, isOwner = true, onEdit = {})
            }
        }
    }

    @Test
    fun companyProfile_light() = captureRoboImage("screenshots/phase3/company_profile_light.png") { Frame(false) }

    @Test
    fun companyProfile_dark() = captureRoboImage("screenshots/phase3/company_profile_dark.png") { Frame(true) }
}
