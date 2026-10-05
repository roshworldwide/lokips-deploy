package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.MediaDimensions
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserStub
import com.lokips.android.ui.feature.auth.SignupContent
import com.lokips.android.ui.feature.auth.UsernameStatus
import com.lokips.android.ui.feature.messages.ConversationContent
import com.lokips.android.ui.feature.messages.ConversationViewModel
import com.lokips.android.ui.feature.messages.InboxContent
import com.lokips.android.ui.feature.messages.SendPostContent
import com.lokips.android.ui.feature.messages.SendPostViewModel
import com.lokips.android.ui.feature.profile.ProfileHeader
import com.lokips.android.ui.feature.videos.VideosContent
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Blank 67 / share spec v2 renders: the Send screen (video and photo, the
 * per-recipient error), the chat share cards (note above the card, clip,
 * photo, text-only, unavailable), the inbox labels, the profile's follow
 * states and the signup username step after a 409. Interactive states
 * (searching, selection, company back) are captured by `Blank67InteractionTest`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class Blank67ScreenshotTest {

    // ── Send video / Send post ───────────────────────────────────────────

    @Composable
    private fun Send(
        dark: Boolean,
        ui: SendPostViewModel.UiState,
        isVideo: Boolean = true,
        mediaUrl: String = Blank67Fixtures.CLIP_URL,
        width: Int? = 1080,
        height: Int? = 1920,
    ) {
        LokipsTheme(darkTheme = dark) {
            Blank67Fixtures.Media {
                Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                    SendPostContent(
                        ui = ui,
                        mediaUrl = mediaUrl,
                        videoUrl = mediaUrl.takeIf { isVideo },
                        isVideo = isVideo,
                        authorHandle = "maya.codes",
                        authorAvatarUrl = null,
                        mediaWidth = width,
                        mediaHeight = height,
                        onBack = {},
                        onCopyLink = {},
                        onWhatsApp = {},
                        onQueryChange = {},
                        onToggle = {},
                        onNoteChange = {},
                        onSend = {},
                    )
                }
            }
        }
    }

    private val loaded = SendPostViewModel.UiState(recipients = Blank67Fixtures.people, loadedOnce = true)

    @Test
    fun send_video_default_light() =
        captureRoboImage("screenshots/blank67/send_video_default_light.png") { Send(false, loaded) }

    @Test
    fun send_video_default_dark() =
        captureRoboImage("screenshots/blank67/send_video_default_dark.png") { Send(true, loaded) }

    @Test
    fun send_post_photo_light() = captureRoboImage("screenshots/blank67/send_post_photo_light.png") {
        Send(false, loaded, isVideo = false, mediaUrl = Blank67Fixtures.PHOTO_URL, width = 1080, height = 1350)
    }

    @Test
    fun send_post_wide_light() = captureRoboImage("screenshots/blank67/send_post_wide_light.png") {
        Send(false, loaded, isVideo = false, mediaUrl = Blank67Fixtures.WIDE_URL, width = 1920, height = 1080)
    }

    @Test
    fun send_error_light() = captureRoboImage("screenshots/blank67/send_error_light.png") {
        val people = Blank67Fixtures.people
        Send(
            false,
            loaded.copy(
                selected = listOf(people[1], people[3]),
                note = "You have to see this",
                error = "@alexj: This account is not accepting messages.\n" +
                    "@marcus: You're offline. Check your connection and try again.",
            ),
        )
    }

    @Test
    fun send_error_single_light() = captureRoboImage("screenshots/blank67/send_error_single_light.png") {
        Send(
            false,
            loaded.copy(selected = listOf(Blank67Fixtures.people[3]), error = "This account is not accepting messages."),
            isVideo = false,
            mediaUrl = Blank67Fixtures.PHOTO_URL,
            width = 1080,
            height = 1350,
        )
    }

    // ── Chat: share cards ────────────────────────────────────────────────

    private val viewerId = "me"
    private val other = "u-maya"
    private val day = 1_750_000_000_000L

    private val maya = Message.SharedPost.Author(id = other, username = "maya.codes", name = "Maya")

    private fun msg(
        id: String,
        from: String,
        body: String,
        minsAfter: Long,
        sharedPostId: String? = null,
        sharedPost: Message.SharedPost? = null,
        mediaUrl: String? = null,
        readAt: Long? = null,
    ) = Message(
        id = id, conversationId = "c1", senderId = from, body = body,
        createdAt = day + minsAfter * 60_000L, mediaUrl = mediaUrl,
        sharedPostId = sharedPostId, sharedPost = sharedPost, readAt = readAt,
    )

    private val shares = listOf(
        msg("m1", other, "Saw your talk — the demo clip is wild", 0),
        // Mine: the note is a normal blue bubble ABOVE the card; time/ticks under it.
        msg(
            "m2", viewerId, "This is the one I meant 👇", 2, sharedPostId = "p-clip",
            sharedPost = Message.SharedPost(
                id = "p-clip", media = listOf(Blank67Fixtures.CLIP_URL), mediaType = "video", author = maya,
                mediaMeta = listOf(MediaDimensions(1080, 1920, 3.0)),
            ),
            readAt = day + 3 * 60_000L,
        ),
        // Theirs: a photo post, sized from mediaMeta (4:5).
        msg(
            "m3", other, "", 4, sharedPostId = "p-photo",
            sharedPost = Message.SharedPost(
                id = "p-photo", media = listOf(Blank67Fixtures.PHOTO_URL), mediaType = "image", author = maya,
                mediaMeta = listOf(MediaDimensions(1080, 1350)),
            ),
        ),
        // A text-only post (shared from web): a compact text card, not a black box.
        msg(
            "m4", other, "", 5, sharedPostId = "p-text",
            sharedPost = Message.SharedPost(
                id = "p-text", media = emptyList(), mediaType = null, author = maya,
                content = "Shipping the new inbox today. Shares now look like the media they carry — no more black boxes.",
            ),
        ),
        // Deleted / unavailable since sharing.
        msg("m5", other, "", 6, sharedPostId = "p-gone", sharedPost = null),
        // A legacy clip with no media type, sized from a wide still.
        msg(
            "m6", viewerId, "", 7, sharedPostId = "p-legacy",
            sharedPost = Message.SharedPost(
                id = "p-legacy", media = listOf(Blank67Fixtures.LEGACY_CLIP_URL), mediaType = null, author = maya,
                mediaMeta = listOf(MediaDimensions(1920, 1080)),
            ),
        ),
        // A plain photo message.
        msg("m7", viewerId, "", 8, mediaUrl = Blank67Fixtures.WIDE_URL),
    )

    @Composable
    private fun Chat(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Blank67Fixtures.Media {
                Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                    ConversationContent(
                        ui = ConversationViewModel.UiState(
                            messages = shares, otherName = "Maya", otherHandle = "maya.codes", isLoading = false,
                        ),
                        viewerId = viewerId,
                        onBack = {}, onOpenProfile = {}, onReply = {}, onLoadOlder = {}, onCancelReply = {},
                        onDraftChange = {}, onPickImage = {}, onRemoveImage = {}, onSend = {},
                    )
                }
            }
        }
    }

    // A tall window, so the whole thread is in one picture (it opens scrolled to the end).
    @Test
    @Config(qualifiers = "w393dp-h1720dp-xxhdpi")
    fun chat_shares_light() = captureRoboImage("screenshots/blank67/chat_shares_light.png") { Chat(false) }

    @Test
    @Config(qualifiers = "w393dp-h1720dp-xxhdpi")
    fun chat_shares_dark() = captureRoboImage("screenshots/blank67/chat_shares_dark.png") { Chat(true) }

    // ── Inbox labels (P-f) ───────────────────────────────────────────────

    private fun conv(id: String, name: String, preview: Conversation.Preview) = Conversation(
        id = id, createdAt = day, lastMessageAt = preview.createdAt, unreadCount = 0,
        participants = listOf(UserStub(viewerId, "You", "you"), UserStub("u-$id", name, name.lowercase())),
        lastMessage = preview,
    )

    private fun preview(from: String, body: String = "", mins: Long, block: Conversation.Preview.() -> Conversation.Preview = { this }) =
        Conversation.Preview(body = body, senderId = from, createdAt = day + mins * 60_000L).block()

    @Test
    fun inbox_labels_light() = captureRoboImage("screenshots/blank67/inbox_labels_light.png") {
        val rows = listOf(
            conv("1", "Maya", preview("u-1", mins = 60) { copy(sharedPostId = "p", sharedPostMediaType = "video") }),
            conv("2", "Alex", preview(viewerId, mins = 50) { copy(sharedPostId = "p", sharedPostMediaType = "image") }),
            conv("3", "Priya", preview("u-3", body = "look at this one", mins = 40) { copy(sharedPostId = "p", sharedPostMediaType = "video") }),
            conv("4", "Marcus", preview("u-4", mins = 30) { copy(mediaUrl = "https://x/1.jpg") }),
            conv("5", "Dana", preview(viewerId, mins = 20) { copy(mediaUrl = "https://x/cv.pdf", documentName = "cv.pdf") }),
            conv("6", "Omar", preview("u-6", mins = 10) { copy(deletedForEveryone = true) }),
        )
        LokipsTheme(darkTheme = false) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                InboxContent(
                    conversations = rows, viewerId = viewerId, isLoading = false,
                    onOpenConversation = {}, onNewMessage = {}, onOpenDrawer = {}, onRefresh = {},
                )
            }
        }
    }

    // ── Profile follow states (B7) ───────────────────────────────────────

    private val bea = User(
        id = "u-bea", name = "Bea Moreno", username = "bea", bio = "Private account. Product designer.",
        isPrivate = true, followers = 210, following = 180, createdAt = 1_710_000_000_000L,
    )

    @Composable
    private fun Header(isFollowing: Boolean, requested: Boolean, followers: Int) {
        ProfileHeader(
            user = bea, isFollowing = isFollowing, followersCount = followers, followPending = false, isSelf = false,
            onOpenFollowers = {}, onOpenFollowing = {}, onOpenProfileViews = {}, onOpenEdit = {},
            onFollow = {}, onMessage = {}, followRequested = requested,
        )
    }

    // Three headers stacked: Follow, Requested (private, no +1), Following (+1).
    @Test
    @Config(qualifiers = "w393dp-h2300dp-xxhdpi")
    fun profile_follow_states_light() = captureRoboImage("screenshots/blank67/profile_follow_states_light.png") {
        LokipsTheme(darkTheme = false) {
            Column(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                Header(isFollowing = false, requested = false, followers = 210)
                Header(isFollowing = false, requested = true, followers = 210)
                Header(isFollowing = true, requested = false, followers = 211)
            }
        }
    }

    // ── Sign-up: back on the username step after a 409 (A1) ──────────────

    @Test
    fun signup_username_taken_light() = captureRoboImage("screenshots/blank67/signup_username_taken_light.png") {
        LokipsTheme(darkTheme = false) {
            Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                SignupContent(
                    step = 2, name = "Maya Rao", email = "maya@example.com", dobMonth = "March", dobDay = "4",
                    dobYear = "1998", username = "maya", password = "secret123", showPassword = false,
                    stepError = "username @maya was just taken — go back and choose another",
                    dobError = false, usernameStatus = UsernameStatus.TAKEN, isLoading = false, serverError = null,
                    months = listOf("March"), days = listOf("4"), years = listOf("1998"),
                    onLeading = {}, onNameChange = {}, onEmailChange = {}, onDobMonthChange = {}, onDobDayChange = {},
                    onDobYearChange = {}, onNext1 = {}, onUsernameChange = {}, onNext2 = {}, onPasswordChange = {},
                    onTogglePassword = {}, onCreate = {},
                )
            }
        }
    }

    @Test
    fun signup_username_unchecked_light() = captureRoboImage("screenshots/blank67/signup_username_unchecked_light.png") {
        LokipsTheme(darkTheme = false) {
            Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                SignupContent(
                    step = 2, name = "Maya Rao", email = "maya@example.com", dobMonth = "March", dobDay = "4",
                    dobYear = "1998", username = "maya", password = "", showPassword = false, stepError = null,
                    dobError = false, usernameStatus = UsernameStatus.UNKNOWN, isLoading = false, serverError = null,
                    months = listOf("March"), days = listOf("4"), years = listOf("1998"),
                    onLeading = {}, onNameChange = {}, onEmailChange = {}, onDobMonthChange = {}, onDobDayChange = {},
                    onDobYearChange = {}, onNext1 = {}, onUsernameChange = {}, onNext2 = {}, onPasswordChange = {},
                    onTogglePassword = {}, onCreate = {},
                )
            }
        }
    }

    // ── Clips opened on a shared clip that is gone (P-j) ─────────────────

    @Test
    fun clips_unavailable() = captureRoboImage("screenshots/blank67/clips_unavailable.png") {
        LokipsTheme(darkTheme = false) {
            VideosContent(
                reels = emptyList(), muted = false, followed = emptySet(), currentUserId = "me",
                onBack = {}, onToggleMute = {}, onToggleLike = {}, onToggleRepost = {}, onViewPost = {},
                onComments = {}, onFollow = {}, onOpenProfile = {}, onShare = {}, startUnavailable = true,
            )
        }
    }
}
