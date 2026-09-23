package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.clubs.CreateClubContent
import com.lokips.android.ui.feature.clubs.CreateClubViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Create Club form (STEP 1-4) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class CreateClubScreenshotTest {

    private val state = CreateClubViewModel.UiState(
        name = "Compose Builders",
        clubId = "compose-builders",
        clubIdTouched = true,
        clubIdAvailable = true,
        description = "A community for Android engineers shipping with Jetpack Compose. " +
            "Share reusable components, discuss patterns, and ship faster together.",
        category = "Technology",
        isPrivate = false,
        requiresApproval = false,
        tags = listOf("#android", "#compose", "#kotlin"),
        rules = "1. Be respectful to all members\n2. No spam or self-promotion\n" +
            "3. Stay on topic\n4. No hate speech or harassment",
        location = "Global",
        website = "https://composebuilders.dev",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                CreateClubContent(
                    ui = state,
                    canSubmit = true,
                    onSetName = {}, onSetClubId = {}, onApplyClubIdSuggestion = {},
                    onSetDescription = {}, onSetCategory = {}, onSetTagInput = {},
                    onAddTag = {}, onRemoveTag = {}, onPickAvatar = {}, onPickBanner = {},
                    onSetVisibilityPrivate = {}, onSetRules = {}, onSetLocation = {},
                    onSetWebsite = {}, onCancel = {}, onSubmit = {},
                )
            }
        }
    }

    @Test
    fun createClub_light() = captureRoboImage("screenshots/phase7/create_club_light.png") { Frame(false) }

    @Test
    fun createClub_dark() = captureRoboImage("screenshots/phase7/create_club_dark.png") { Frame(true) }
}
