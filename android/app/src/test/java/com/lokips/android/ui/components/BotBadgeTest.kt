package com.lokips.android.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.feature.profile.ProfileHeader
import com.lokips.android.ui.feature.profile.UserRow
import com.lokips.android.ui.theme.LokipsTheme
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The bot badge renders at real call sites iff the payload's *IsBot flag is
 * true, reading "<label> account" to accessibility (fallback label
 * "Automated"). Payloads are decoded from wire JSON, as the app receives them.
 */
@RunWith(RobolectricTestRunner::class)
// Pinned: Robolectric 4.14 tops out at SDK 35 and refuses the app's targetSdk 36.
@Config(sdk = [35])
// Real text metrics, for the width checks.
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BotBadgeTest {
    @get:Rule val compose = createComposeRule()

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }

    private fun post(extra: String = "", name: String = "Market Pulse", handle: String = "pulse", createdAt: Long = 0) =
        json.decodeFromString<Post>(
            """{"id":"p1","userId":"u1","authorName":"$name","authorHandle":"$handle","content":"Sensex up 1%",""" +
                """"media":[],"hashtags":[],"replySettings":{"permission":"everyone","canChange":true},""" +
                """"timestamp":"t","createdAt":$createdAt,"likes":3,"reposts":0,"comments":1,"shares":0,"impressions":0$extra}""",
        )

    private fun user(extra: String = "") =
        json.decodeFromString<User>("""{"id":"u1","name":"Market Pulse","username":"pulse"$extra}""")

    private fun render(content: @Composable () -> Unit) {
        val store = FeedStore(
            mockk<PostRepository>(relaxed = true),
            object : Haptics { override fun lightTap() {} },
            CoroutineScope(Dispatchers.Unconfined),
        )
        compose.setContent {
            LokipsTheme {
                CompositionLocalProvider(
                    LocalFeedStore provides store,
                    LocalCurrentUser provides null,
                    LocalAccountBlockStore provides AccountBlockStore(RuntimeEnvironment.getApplication(), json),
                    LocalToastController provides ToastController(),
                    LocalInspectionMode provides true,
                ) { content() }
            }
        }
    }

    private fun assertBadge(label: String) =
        compose.onNodeWithContentDescription("$label account").assertExists()

    /** Also checks the row itself rendered, so an absent badge isn't an empty screen. */
    private fun assertNoBadge(label: String = "Automated") {
        compose.onNodeWithText("@pulse", useUnmergedTree = true).assertExists()
        compose.onNodeWithContentDescription("$label account").assertDoesNotExist()
    }

    @Test fun component_draws_nothing_without_a_label() {
        render {
            BotBadge(null)
            BotBadge("  ")
        }
        compose.onNodeWithContentDescription("Automated account").assertDoesNotExist()
        compose.onNodeWithContentDescription("   account").assertDoesNotExist()
    }

    @Test fun post_card_shows_no_badge_for_a_human_author() {
        render { PostCardView(post()) }
        assertNoBadge()
    }

    @Test fun post_card_shows_fallback_badge_for_a_bot_without_label() {
        render { PostCardView(post(""","authorIsBot":true""")) }
        assertBadge("Automated")
    }

    @Test fun post_card_shows_the_custom_label() {
        render { PostCardView(post(""","authorIsBot":true,"authorBotLabel":"Newsbot"""")) }
        assertBadge("Newsbot")
    }

    @Test fun post_card_ignores_a_label_without_the_flag() {
        render { PostCardView(post(""","authorBotLabel":"Newsbot"""")) }
        assertNoBadge("Newsbot")
    }

    @Test fun profile_header_badge_follows_is_bot() {
        render { Header(user(""","isBot":true""")) }
        assertBadge("Automated")
    }

    @Test fun profile_header_has_no_badge_for_a_human() {
        render { Header(user()) }
        assertNoBadge()
    }

    @Test fun user_row_badge_follows_is_bot() {
        val bot = user(""","isBot":true,"botLabel":"Market Bot"""")
        render { UserRow(bot.name, bot.username, bot.avatar, onClick = {}, botLabel = bot.badgeLabel) }
        assertBadge("Market Bot")
    }

    // A 360dp phone, with a seeded persona whose name and handle can't both fit
    // beside the badge. The name used to absorb the badge's whole width while
    // the @handle kept all of its own, so a bot was identified only by its handle.
    @Test @Config(qualifiers = "w360dp-h800dp")
    fun post_card_name_keeps_room_beside_the_badge() = assertNameKeepsRoom(label = null, minName = 60.dp)

    @Test @Config(qualifiers = "w360dp-h800dp")
    fun post_card_name_survives_a_max_length_label() =
        assertNameKeepsRoom(label = "Automated market updates", minName = 24.dp)

    private fun assertNameKeepsRoom(label: String?, minName: Dp) {
        val name = "Technical with Shreya"
        val flags = ""","authorIsBot":true""" + (label?.let { ""","authorBotLabel":"$it"""" } ?: "")
        // A recent post, so the time reads "3h" rather than a full date.
        val createdAt = System.currentTimeMillis() - 3 * 3_600_000L
        render {
            Column {
                PostCardView(post(flags, name = name, handle = "technicalshreya", createdAt = createdAt))
                Box { BotBadge(label ?: "Automated") }
            }
        }
        val nameWidth = width(name)
        val handleWidth = width("@technicalshreya")
        assertTrue("name got $nameWidth", nameWidth >= minName)
        assertTrue("name $nameWidth narrower than handle $handleWidth", nameWidth >= handleWidth)
        // The card's badge is as wide as a free-standing one, so it isn't clipped.
        val badges = compose.onAllNodesWithContentDescription("${label ?: "Automated"} account", useUnmergedTree = true)
            .fetchSemanticsNodes().map { it.boundsInRoot.width }
        assertEquals(2, badges.size)
        assertEquals(badges[1], badges[0], 0.5f)
    }

    private fun width(text: String): Dp =
        compose.onNodeWithText(text, useUnmergedTree = true).getBoundsInRoot().let { it.right - it.left }

    @Composable
    private fun Header(user: User) = ProfileHeader(
        user = user, isFollowing = false, followersCount = 0, followPending = false, isSelf = false,
        onOpenFollowers = {}, onOpenFollowing = {}, onOpenProfileViews = {},
        onOpenEdit = {}, onFollow = {}, onMessage = {},
    )
}
