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
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.feed.PostDetailContent
import com.lokips.android.ui.feature.feed.PostDetailViewModel
import com.lokips.android.ui.theme.LokipsTheme
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The X/Twitter conversation model on Android (client 2026-08-05): a reply IS a
 * post, so opening one makes it the HERO of its own screen — its own body,
 * stats and action bar — with the conversation that led there above it and its
 * own replies below. These renders capture all three rungs of that ladder:
 *
 *   1. `post_view`   — the post as hero, only its DIRECT replies listed.
 *   2. `reply_as_post` — reply B as hero, post above as context, C below.
 *   3. `reply_deep`  — reply C as hero, post + B above, D below.
 *
 * Run: `./gradlew recordRoborazziDebug --tests '*ReplyThreadScreenshotTest'`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ReplyThreadScreenshotTest {

    private val base = 1_750_000_000_000L

    private val post = Post(
        id = "p1", userId = "u1", authorName = "User A", authorHandle = "usera",
        authorAvatar = null,
        content = "Shipping the new reply system today — every reply is a post of its own.",
        media = emptyList(), mediaType = null, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = base,
        likes = 12, reposts = 2, comments = 4, shares = 1, impressions = 3_400,
    )

    private fun reply(
        id: String,
        parent: String?,
        author: String,
        handle: String,
        content: String,
        minutesAgo: Long,
        likes: Int = 0,
        repliesCount: Int = 0,
    ) = Reply(
        id = id, postId = "p1", parentReplyId = parent, userId = handle,
        authorName = author, authorHandle = handle, authorAvatar = null,
        content = content, mentionedUsers = emptyList(),
        timestamp = "", createdAt = base - minutesAgo * 60_000,
        likes = likes, reposts = 0, repliesCount = repliesCount,
    )

    private val b = reply("r-b", null, "User B", "userb", "Nice post! This is a reply to the post.", 30, likes = 3, repliesCount = 1)
    private val b2 = reply("r-b2", null, "User E", "usere", "A second direct reply to the post.", 20)
    private val c = reply("r-c", "r-b", "User C", "userc", "I agree — this is a reply TO THE REPLY above.", 15, likes = 1, repliesCount = 1)
    private val d = reply("r-d", "r-c", "User D", "userd", "And this is 3 levels deep — a reply to that reply.", 5)

    @Composable
    private fun Frame(
        dark: Boolean,
        ui: PostDetailViewModel.UiState,
        focusReplyId: String?,
    ) {
        val ctx = RuntimeEnvironment.getApplication()
        val store = FeedStore(
            mockk<PostRepository>(relaxed = true),
            object : Haptics { override fun lightTap() {} },
            CoroutineScope(Dispatchers.Unconfined),
        )
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(
                LocalFeedStore provides store,
                LocalCurrentUser provides null,
                LocalAccountBlockStore provides AccountBlockStore(ctx, Json {}),
                LocalToastController provides ToastController(),
                LocalInspectionMode provides true,
            ) {
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                    PostDetailContent(
                        post = post,
                        ui = ui,
                        onBack = {},
                        onOpenProfile = {},
                        onOpenHashtag = {},
                        focusReplyId = focusReplyId,
                        onOpenReplyThread = {},
                        onRetry = {},
                        onRetryReplies = {},
                        onLoadMoreReplies = {},
                        onSubmitReply = {},
                        onSubmitNestedReply = { _, _ -> },
                        onToggleReplyLike = {},
                        onToggleReplyRepost = {},
                        onToggleReplySave = {},
                        onDeleteReply = {},
                    )
                }
            }
        }
    }

    /** 1. The post as hero — ONLY its direct replies; nothing nested leaks in. */
    @Test
    fun post_view() = captureRoboImage("screenshots/replies/1_post_view.png") {
        Frame(
            dark = false,
            ui = PostDetailViewModel.UiState(replies = listOf(b, b2), hasLoadedReplies = true),
            focusReplyId = null,
        )
    }

    /** 2. Reply B opened AS A POST — post above as context, C listed below. */
    @Test
    fun reply_as_post() = captureRoboImage("screenshots/replies/2_reply_as_post.png") {
        Frame(
            dark = false,
            ui = PostDetailViewModel.UiState(
                replies = listOf(c),
                hasLoadedReplies = true,
                focusedReply = b,
                ancestors = emptyList(),
            ),
            focusReplyId = b.id,
        )
    }

    /** 3. One level deeper: C as hero, post + B above it, D below. */
    @Test
    fun reply_deep() = captureRoboImage("screenshots/replies/3_reply_deep.png") {
        Frame(
            dark = false,
            ui = PostDetailViewModel.UiState(
                replies = listOf(d),
                hasLoadedReplies = true,
                focusedReply = c,
                ancestors = listOf(b),
            ),
            focusReplyId = c.id,
        )
    }

    /** 4. Dark theme parity for the reply-as-post screen. */
    @Test
    fun reply_as_post_dark() = captureRoboImage("screenshots/replies/4_reply_as_post_dark.png") {
        Frame(
            dark = true,
            ui = PostDetailViewModel.UiState(
                replies = listOf(c),
                hasLoadedReplies = true,
                focusedReply = b,
                ancestors = emptyList(),
            ),
            focusReplyId = b.id,
        )
    }
}
