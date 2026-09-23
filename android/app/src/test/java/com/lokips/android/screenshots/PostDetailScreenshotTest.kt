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
 * Headless render of the full post detail page — author header, body, engagement
 * stats, the actions bar and a threaded reply list (with one nested reply) — for
 * side-by-side review against iOS `PostDetailView`. Roborazzi renders
 * [PostDetailContent] via Robolectric. Run: `./gradlew recordRoborazziDebug`.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class PostDetailScreenshotTest {

    private val fiveHoursAgo = 1_750_000_000_000L

    private val post = Post(
        id = "p1", userId = "u1", authorName = "Christy Flatley", authorHandle = "christy",
        authorAvatar = null,
        content = "Just shipped the Android post-detail view — threaded replies, live engagement counts and pixel-parity with the web. What should we port next? #Android #Compose",
        media = emptyList(), mediaType = null, hashtags = listOf("Android", "Compose"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = fiveHoursAgo,
        likes = 1284, reposts = 96, comments = 3, shares = 12, impressions = 91_500,
        isLiked = true,
    )

    private fun reply(
        id: String,
        parent: String?,
        author: String,
        handle: String,
        content: String,
        createdAt: Long,
        likes: Int,
        isLiked: Boolean = false,
    ) = Reply(
        id = id, postId = "p1", parentReplyId = parent, userId = handle,
        authorName = author, authorHandle = handle, authorAvatar = null,
        content = content, mentionedUsers = emptyList(),
        timestamp = "", createdAt = createdAt, likes = likes, reposts = 0, isLiked = isLiked,
    )

    private val replies = listOf(
        reply("r1", null, "Alex Johnson", "alex_johnson", "This looks fantastic — the nested threading finally matches iOS. 🎉", fiveHoursAgo - 3_600_000, likes = 42, isLiked = true),
        reply("r2", "r1", "Christy Flatley", "christy", "Thanks Alex! Threading was the tricky part — flattening the tree by depth did it.", fiveHoursAgo - 3_000_000, likes = 8),
        reply("r3", null, "Priya Nair", "priyacodes", "Please port the search screen next — the hashtag tabs are 🔥", fiveHoursAgo - 1_800_000, likes = 15),
    )

    private val ui = PostDetailViewModel.UiState(
        replies = replies,
        hasLoadedReplies = true,
    )

    @Composable
    private fun Frame(dark: Boolean) {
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

    @Test
    fun post_detail_light() = captureRoboImage("screenshots/phase7/post_detail_light.png") { Frame(false) }

    @Test
    fun post_detail_dark() = captureRoboImage("screenshots/phase7/post_detail_dark.png") { Frame(true) }
}
