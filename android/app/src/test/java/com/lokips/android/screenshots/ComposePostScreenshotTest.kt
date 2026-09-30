package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalInspectionMode
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.feed.ComposePostContent
import com.lokips.android.ui.feature.feed.ComposePostViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the compose-post screen with a draft in progress — avatar,
 * body text, the media/emoji/schedule toolbar, reply-audience trigger and the
 * character counter — for side-by-side review against iOS `ComposePostView`.
 * Roborazzi renders [ComposePostContent] via Robolectric.
 * Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ComposePostScreenshotTest {

    private val currentUser = User(
        id = "me", name = "Christy Flatley", username = "christy", email = "christy@example.com",
        bio = "Android engineer", avatar = null, type = UserType.INDIVIDUAL,
        joinedDate = "2021-03-01", createdAt = 1_614_556_800_000L,
        subscriptionTier = SubscriptionTier.PORTFOLIO,
        followers = 4_200, following = 312,
        interests = emptyList(), followingList = emptyList(),
    )

    private val ui = ComposePostViewModel.UiState(
        text = "Shipping the Android compose screen next — media picker, threads, emoji, scheduling and per-post reply audience. What should we build after this? 🚀 #Android",
        replyPermission = ReplyPermission.EVERYONE,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(
                LocalCurrentUser provides currentUser,
                LocalToastController provides ToastController(),
                LocalInspectionMode provides true,
            ) {
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                    ComposePostContent(
                        ui = ui,
                        charLimit = 5000,
                        onClose = {},
                        onSubmit = {},
                        onSetText = {},
                        onAppendText = {},
                        onSetReplyPermission = {},
                        onRemoveImage = {},
                        onRemoveVideo = {},
                        onAddThreadPost = {},
                        onRemoveThreadPost = {},
                        onUpdateThreadPost = { _, _ -> },
                        onSetScheduledAt = {},
                        onClearSchedule = {},
                        onSetLocation = {},
                        onClearLocation = {},
                        onTogglePoll = {},
                        onAddPollOption = {},
                        onRemovePollOption = {},
                        onUpdatePollOption = { _, _ -> },
                        onRemovePoll = {},
                        onPickImage = {},
                        onPickVideo = {},
                    )
                }
            }
        }
    }

    @Test
    fun compose_post_light() = captureRoboImage("screenshots/phase7/compose_post_light.png") { Frame(false) }

    @Test
    fun compose_post_dark() = captureRoboImage("screenshots/phase7/compose_post_dark.png") { Frame(true) }
}
