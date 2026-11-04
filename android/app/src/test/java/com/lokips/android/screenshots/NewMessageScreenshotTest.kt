package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.feature.messages.NewMessageContent
import com.lokips.android.ui.feature.messages.NewMessageViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the "New message" people-search — port of iOS
 * `NewMessageView`. Populated results state with verified badges.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class NewMessageScreenshotTest {

    private fun user(
        id: String,
        name: String,
        username: String,
        verified: Boolean,
        type: UserType = UserType.INDIVIDUAL,
    ) = User(
        id = id, name = name, username = username, email = "$username@lokips.com",
        bio = "", avatar = null, banner = null, type = type, isVerified = verified,
        isOnboarded = true, allowMessages = true, emailVerified = true,
        joinedDate = "2025-01-01", createdAt = 1_710_000_000_000L,
        subscriptionTier = SubscriptionTier.FREE, followers = 0, following = 0,
        interests = emptyList(), followingList = emptyList(),
    )

    private val ui = NewMessageViewModel.UiState(
        query = "al",
        isSearching = false,
        results = listOf(
            user("u1", "Alex Johnson", "alex_johnson", verified = true),
            user("u2", "Alicia Keys", "alicia", verified = true, type = UserType.COMPANY),
            user("u3", "Alan Turing", "alan", verified = false),
            user("u4", "Albert Chen", "albchen", verified = false),
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                NewMessageContent(
                    ui = ui,
                    onBack = {},
                    onQueryChange = {},
                    onClearQuery = {},
                    onPick = {},
                    onRetry = {},
                    onNearEnd = {},
                )
            }
        }
    }

    @Test
    fun newMessage_light() = captureRoboImage("screenshots/phase7/messages_new_light.png") { Frame(false) }

    @Test
    fun newMessage_dark() = captureRoboImage("screenshots/phase7/messages_new_dark.png") { Frame(true) }
}
