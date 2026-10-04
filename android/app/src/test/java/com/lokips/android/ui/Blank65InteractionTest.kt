package com.lokips.android.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.NewPostAuthor
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionTopicRef
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.feature.profile.FollowTab
import com.lokips.android.ui.feature.profile.FollowersFollowingContent
import com.lokips.android.ui.feature.profile.FollowersFollowingViewModel
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.feed.FeedContent
import com.lokips.android.ui.feature.feed.NewPostsPill
import com.lokips.android.ui.feature.opinions.ComposeOpinionSheet
import com.lokips.android.ui.feature.saved.SavedContent
import com.lokips.android.ui.feature.saved.SavedTab
import com.lokips.android.ui.feature.saved.SavedViewModel
import com.lokips.android.ui.feature.search.SearchContent
import com.lokips.android.ui.feature.search.SearchTab
import com.lokips.android.ui.feature.search.SearchViewModel
import com.lokips.android.ui.theme.LokipsTheme
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Blank 65 interactions a screenshot can't show: pull-to-refresh, the "N new
 * posts" pill, a clip tile, the Saved opinion rows, and the compose sheet's
 * identity line — driven through the real composables under Robolectric.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w393dp-h851dp-xxhdpi")
class Blank65InteractionTest {

    @get:Rule val compose = createComposeRule()

    private fun post(id: String, video: Boolean = false) = Post(
        id = id, userId = "u-$id", authorName = "Author $id", authorHandle = "author$id", content = "Post $id",
        media = if (video) listOf("https://cdn.example/$id.mp4") else emptyList(),
        mediaType = if (video) PostMediaType.VIDEO else null, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = 1_750_000_000_000L, likes = 1, reposts = 0, comments = 0, shares = 0, impressions = 12_400,
    )

    private fun setContent(content: @Composable () -> Unit) {
        val ctx = RuntimeEnvironment.getApplication()
        val store = FeedStore(mockk<PostRepository>(relaxed = true), object : Haptics { override fun lightTap() {} }, CoroutineScope(Dispatchers.Unconfined))
        compose.setContent {
            LokipsTheme(darkTheme = false) {
                CompositionLocalProvider(
                    LocalFeedStore provides store,
                    LocalCurrentUser provides null,
                    LocalAccountBlockStore provides AccountBlockStore(ctx, Json {}),
                    LocalToastController provides ToastController(),
                    LocalInspectionMode provides true,
                ) {
                    Box(Modifier.fillMaxSize()) { content() }
                }
            }
        }
    }

    @Composable
    private fun Feed(onRefresh: () -> Unit = {}, pill: NewPostsPill? = null, onShowNewPosts: () -> Unit = {}) {
        FeedContent(
            posts = listOf(post("a"), post("b")),
            tab = FeedStore.TabState(hasMore = false),
            onOpenDrawer = {}, unreadNotifications = 0, onOpenNotifications = {}, onOpenSearch = {},
            onOpenCompose = {}, onOpenWebNetwork = {}, onOpenPost = {}, onOpenProfile = {}, onOpenHashtag = {},
            onRefresh = onRefresh, onLoadMore = {}, newPosts = pill, onShowNewPosts = onShowNewPosts,
        )
    }

    @Test
    fun `pulling the Social feed down refreshes it`() {
        var refreshes = 0
        setContent { Feed(onRefresh = { refreshes++ }) }
        compose.onNodeWithText("Post a").performTouchInput { swipeDown(startY = top, endY = top + 900f, durationMillis = 400) }
        compose.waitForIdle()
        assertEquals(1, refreshes)
    }

    @Test
    fun `the new posts pill shows its count and a tap asks for them`() {
        var taps = 0
        val pill = NewPostsPill(12, listOf(NewPostAuthor("u1", "Meera", "meera")))
        setContent { Feed(pill = pill, onShowNewPosts = { taps++ }) }
        compose.onNodeWithContentDescription("12 new posts. Show them").assertIsDisplayed().performClick()
        assertEquals(1, taps)
    }

    @Test
    fun `the Clips tab shows the grid, and a tile opens that clip`() {
        var opened: String? = null
        setContent {
            SearchContent(
                ui = SearchViewModel.UiState(tab = SearchTab.CLIPS, clips = listOf(post("c1", video = true), post("c2", video = true))),
                onOpenClip = { opened = it },
            )
        }
        compose.onNodeWithText("Clips").assertIsDisplayed()
        compose.onAllNodesWithContentDescription("Play clip: Post c2, 12.4K views").onFirst().performClick()
        assertEquals("c2", opened)
    }

    @Test
    fun `saved topics and opinions open their thread`() {
        var topicOpened: String? = null
        var opinionOpened: Pair<String, String>? = null
        val ref = OpinionTopicRef("t1", "diwali2026", "L.diwali2026", "Diwali plans")
        val ui = SavedViewModel.UiState(
            tab = SavedTab.OPINIONS,
            savedTopics = listOf(LTopic(id = "t2", slug = "genzvoice", name = "L.genzvoice", description = "Speak freely", createdAt = 1L, creatorHandle = "arjun")),
            savedOpinions = listOf(
                Opinion(id = "o1", topicId = "t1", authorOpinionId = "opnionK9J2V6", text = "Kaju katli", avatarSeed = "s", createdAt = 1L, isSaved = true, topic = ref),
            ),
        )
        setContent {
            SavedContent(
                ui = ui, onBack = {}, onSelectTab = {}, onOpenPost = {}, onOpenTool = {}, onOpenProfile = {}, onOpenHashtag = {},
                onOpenLTopic = { topicOpened = it },
                onOpenOpinion = { slug, id -> opinionOpened = slug to id },
            )
        }
        compose.onNodeWithText("Saved (2)").assertIsDisplayed()
        // Tap the rows' own text (the merged row's centre can fall in the
        // creator link's 48dp touch target, which opens the profile instead).
        compose.onNodeWithText("Speak freely", useUnmergedTree = true).performClick()
        assertEquals("genzvoice", topicOpened)
        compose.onNodeWithText("Kaju katli", useUnmergedTree = true).performClick()
        assertEquals("diwali2026" to "o1", opinionOpened)
    }

    @Test
    fun `the compose sheet shows the viewer's opinion ID above the text field`() {
        val topic = LTopic(id = "t1", slug = "diwali2026", name = "L.diwali2026", description = "Diwali plans", createdAt = 1L)
        setContent {
            ComposeOpinionSheet(topic = topic, opinionId = "opnion7X9K2M", posting = false, onDismiss = {}, onPost = { _, _ -> })
        }
        // iOS's two lines, merged into one node: "You'll appear as <ID>" over "Anonymous to others, always."
        val line = compose.onNodeWithText("You'll appear as opnion7X9K2M")
        line.assertIsDisplayed()
        compose.onNodeWithText("Anonymous to others, always.").assertIsDisplayed()
        val lineBottom = line.fetchSemanticsNode().boundsInRoot.bottom
        val fieldTop = compose.onNodeWithText("What do you think? Speak freely.").fetchSemanticsNode().boundsInRoot.top
        assert(lineBottom < fieldTop) { "identity line ($lineBottom) should sit above the text field ($fieldTop)" }
    }

    private fun user(id: String, name: String, username: String) = User(
        id = id, name = name, username = username, email = "$username@example.com",
        bio = "", avatar = null, type = UserType.INDIVIDUAL, isVerified = false,
        joinedDate = "2026-10-03", createdAt = 1L, subscriptionTier = SubscriptionTier.FREE,
        followers = 1, following = 1, interests = emptyList(), followingList = emptyList(),
    )

    /** E: another user's Followers list → tap a person → their profile (by username). */
    @Test
    fun `tapping a person in a followers list opens their profile`() {
        var opened: String? = null
        val ui = FollowersFollowingViewModel.UiState(
            loading = false,
            profileUser = user("b", "Bob Creator", "bob65"),
            followers = listOf(user("a", "Alice Viewer", "alice65"), user("c", "Carol Fan", "carol65")),
        )
        setContent {
            FollowersFollowingContent(ui = ui, showRequests = false, canSee = true, initialTab = FollowTab.FOLLOWERS, onOpenProfile = { opened = it })
        }
        compose.onNodeWithText("Carol Fan", useUnmergedTree = true).assertIsDisplayed().performClick()
        assertEquals("carol65", opened)
    }
}
