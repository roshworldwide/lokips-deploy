package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.ui.feature.settings.SettingsAccountContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Settings → Account tab for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class SettingsAccountScreenshotTest {

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background).padding(16.dp)) {
                SettingsAccountContent(
                    username = "rosh",
                    name = "Roshan Raj",
                    email = "rosh@lokips.com",
                    phone = "Not set",
                    phoneVerified = false,
                    isProcessing = false,
                    editingName = false,
                    nameDraft = "",
                    onNameDraftChange = {},
                    onStartEditName = {},
                    onCancelEditName = {},
                    onSaveName = {},
                    onVerifyPhone = {},
                    onChangePassword = {},
                    onDeactivateAccount = {},
                    onDeleteAccount = {},
                )
            }
        }
    }

    @Test
    fun settingsAccount_light() = captureRoboImage("screenshots/phase4/settings_account_light.png") { Frame(false) }

    @Test
    fun settingsAccount_dark() = captureRoboImage("screenshots/phase4/settings_account_dark.png") { Frame(true) }
}
