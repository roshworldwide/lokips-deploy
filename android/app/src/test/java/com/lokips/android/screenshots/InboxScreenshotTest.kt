package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.UserStub
import com.lokips.android.ui.feature.messages.InboxContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the Messages inbox (conversation list) — port of iOS
 * `InboxView`. Populated state: unread badges, "You:" preview prefix, photo
 * preview, and relative timestamps.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class InboxScreenshotTest {

    private val viewerId = "me"
    private val now = 1_750_000_000_000L

    private fun conv(
        id: String,
        name: String,
        username: String,
        preview: String,
        fromMe: Boolean,
        unread: Int,
        agoMs: Long,
    ) = Conversation(
        id = id,
        createdAt = now - 86_400_000L,
        lastMessageAt = now - agoMs,
        unreadCount = unread,
        participants = listOf(
            UserStub(id = viewerId, name = "You", username = "you"),
            UserStub(id = "u-$id", name = name, username = username),
        ),
        lastMessage = Conversation.Preview(
            body = preview,
            senderId = if (fromMe) viewerId else "u-$id",
            createdAt = now - agoMs,
        ),
    )

    private val conversations = listOf(
        conv("1", "Christy Flatley", "christy", "Sounds great — see you at 3! 🙌", fromMe = false, unread = 2, agoMs = 5 * 60_000L),
        conv("2", "Alex Johnson", "alex_johnson", "I'll send the deck over tonight.", fromMe = true, unread = 0, agoMs = 2 * 3_600_000L),
        conv("3", "Priya Nair", "priya", "", fromMe = false, unread = 1, agoMs = 26 * 3_600_000L),
        conv("4", "Marcus Lee", "marcus", "Thanks for the review — merged it 🚀", fromMe = false, unread = 0, agoMs = 3 * 86_400_000L),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                InboxContent(
                    conversations = conversations,
                    viewerId = viewerId,
                    isLoading = false,
                    onOpenConversation = {},
                    onNewMessage = {},
                    onOpenDrawer = {},
                    onRefresh = {},
                )
            }
        }
    }

    @Test
    fun inbox_light() = captureRoboImage("screenshots/phase7/messages_inbox_light.png") { Frame(false) }

    @Test
    fun inbox_dark() = captureRoboImage("screenshots/phase7/messages_inbox_dark.png") { Frame(true) }
}
