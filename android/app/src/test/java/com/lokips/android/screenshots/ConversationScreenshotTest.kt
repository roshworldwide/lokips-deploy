package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Message
import com.lokips.android.ui.feature.messages.ConversationContent
import com.lokips.android.ui.feature.messages.ConversationViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of a DM thread + composer — port of iOS `ConversationView`.
 * Own bubbles right (blue), other's left (hover surface), with a quoted reply
 * and a draft in the composer.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ConversationScreenshotTest {

    private val viewerId = "me"
    private val other = "u-christy"
    private val day = 1_750_000_000_000L

    private fun msg(id: String, from: String, body: String, minsAfter: Long, replyTo: String? = null) =
        Message(
            id = id,
            conversationId = "c1",
            senderId = from,
            body = body,
            replyTo = replyTo,
            createdAt = day + minsAfter * 60_000L,
        )

    private val messages = listOf(
        msg("m1", other, "Hey! Did you get a chance to look at the new feed layout?", 0),
        msg("m2", viewerId, "Yes — it looks fantastic. The post card matches iOS pixel-for-pixel now 🎉", 2),
        msg("m3", other, "Amazing. I was worried about the dark theme surfaces.", 4),
        msg("m4", viewerId, "Nailed it. #1D9BF0 brand, X-style dim greys.", 5),
        msg("m5", other, "Could you send over the review notes when you get a sec?", 7, replyTo = "m2"),
        msg("m6", viewerId, "On it — sending in a couple minutes.", 9),
    )

    private val ui = ConversationViewModel.UiState(
        messages = messages,
        otherName = "Christy Flatley",
        otherHandle = "christy",
        otherAvatar = null,
        isLoading = false,
        hasOlder = true,
        draft = "Here you go 👇",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                ConversationContent(
                    ui = ui,
                    viewerId = viewerId,
                    onBack = {},
                    onOpenProfile = {},
                    onReply = {},
                    onLoadOlder = {},
                    onCancelReply = {},
                    onDraftChange = {},
                    onPickImage = {},
                    onRemoveImage = {},
                    onSend = {},
                )
            }
        }
    }

    @Test
    fun conversation_light() = captureRoboImage("screenshots/phase7/messages_conversation_light.png") { Frame(false) }

    @Test
    fun conversation_dark() = captureRoboImage("screenshots/phase7/messages_conversation_dark.png") { Frame(true) }
}
