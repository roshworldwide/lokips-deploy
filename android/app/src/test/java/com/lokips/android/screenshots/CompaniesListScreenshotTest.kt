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
import com.lokips.android.ui.feature.companies.CompaniesListContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the signed-in user's owned-companies list for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CompaniesListScreenshotTest {

    private val companies = listOf(
        Company(
            id = "co1", ownerId = "u1", name = "Lokips Inc.",
            industry = "Technology", city = "Bengaluru",
            tagline = "Building the social network for builders.",
            description = "", createdAt = 1_710_000_000_000L,
        ),
        Company(
            id = "co2", ownerId = "u1", name = "Northwind Studios",
            industry = "Media & Entertainment", city = "Mumbai",
            tagline = "Award-winning animation and post-production.",
            description = "", createdAt = 1_709_000_000_000L,
        ),
        Company(
            id = "co3", ownerId = "u1", name = "Harbor Robotics",
            industry = "Manufacturing", city = "Pune",
            tagline = "Autonomous warehouse fleets for modern logistics.",
            description = "", createdAt = 1_708_000_000_000L,
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CompaniesListContent(
                    companies = companies,
                    isLoading = false,
                    onOpenCompany = {},
                    onCreateCompany = {},
                    onOpenDrawer = {},
                )
            }
        }
    }

    @Test
    fun companiesList_light() = captureRoboImage("screenshots/phase7/companies_list_light.png") { Frame(false) }

    @Test
    fun companiesList_dark() = captureRoboImage("screenshots/phase7/companies_list_dark.png") { Frame(true) }
}
