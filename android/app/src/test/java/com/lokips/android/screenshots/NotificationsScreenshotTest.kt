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
import com.lokips.android.data.model.LokipsNotification
import com.lokips.android.data.model.NotificationType
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.feature.notifications.NotificationsContent
import com.lokips.android.ui.feature.notifications.NotificationsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Headless render of the notifications list (Phase 7) — populated with a mix of
 * notification types plus a pending follow-request strip — for side-by-side
 * review against iOS `NotificationsView`. Renders [NotificationsContent] directly
 * so no Hilt/VM host is required.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class NotificationsScreenshotTest {

    private val now = 1_750_000_000_000L

    private fun user(id: String, name: String, username: String) = User(
        id = id, name = name, username = username, email = "$username@lokips.com",
        bio = "Building things on Lokips.", avatar = null, banner = null,
        type = UserType.INDIVIDUAL, isVerified = false, isOnboarded = true,
        allowMessages = true, emailVerified = true,
        joinedDate = "2025-01-01", createdAt = 1_710_000_000_000L,
        subscriptionTier = SubscriptionTier.PORTFOLIO, followers = 210, following = 180,
        interests = emptyList(), followingList = emptyList(),
    )

    private fun note(
        id: String,
        type: NotificationType,
        actor: String,
        handle: String,
        ageMs: Long,
        isRead: Boolean = false,
        postPreview: String? = null,
        messagePreview: String? = null,
    ) = LokipsNotification(
        id = id,
        type = type,
        actorId = "actor-$id",
        postId = "post-$id",
        payload = LokipsNotification.Payload(
            userName = actor,
            userHandle = handle,
            postPreview = postPreview,
            messagePreview = messagePreview,
        ),
        isRead = isRead,
        createdAt = now - ageMs,
    )

    private val state = NotificationsViewModel.UiState(
        items = listOf(
            note("n1", NotificationType.LIKE, "Alex Johnson", "alex_johnson", 2 * 60_000L,
                postPreview = "Just shipped the new feed — pixel-perfect parity with iOS."),
            note("n2", NotificationType.FOLLOW, "Priya Nair", "priya", 18 * 60_000L),
            note("n3", NotificationType.REPLY, "Marcus Lee", "marcus", 55 * 60_000L, isRead = true,
                postPreview = "This is exactly the pattern we needed. Nicely done!"),
            note("n4", NotificationType.REPOST, "Dana White", "danaw", 3 * 3_600_000L, isRead = true,
                postPreview = "Dark mode mirrors the web theme exactly."),
            note("n5", NotificationType.MESSAGE, "Christy Flatley", "christy", 6 * 3_600_000L, isRead = true,
                messagePreview = "Hey! Are you free to review the payouts screen tomorrow?"),
            note("n6", NotificationType.TOOL_LIKE, "Sam Rivera", "samr", 26 * 3_600_000L, isRead = true,
                postPreview = "Loved your Roborazzi render harness."),
        ),
        nextCursor = null,
        pendingRequests = listOf(
            user("r1", "Jordan Blake", "jordanb"),
            user("r2", "Mei Tanaka", "mei"),
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(LocalInspectionMode provides true) {
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                    NotificationsContent(
                        ui = state,
                        onOpenDrawer = {},
                        onMarkAllRead = {},
                        onSelectFilter = {},
                        onNotificationClick = {},
                        onOpenProfile = {},
                        onAccept = {},
                        onDecline = {},
                        onLoadMore = {},
                    )
                }
            }
        }
    }

    @Test
    fun notifications_light() = captureRoboImage("screenshots/phase7/notifications_light.png") { Frame(false) }

    @Test
    fun notifications_dark() = captureRoboImage("screenshots/phase7/notifications_dark.png") { Frame(true) }
}
