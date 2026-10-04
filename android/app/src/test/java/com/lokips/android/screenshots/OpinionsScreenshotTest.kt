package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionTopicRef
import com.lokips.android.ui.feature.opinions.ComposeOpinionSheet
import com.lokips.android.ui.feature.opinions.LTopicDetailContent
import com.lokips.android.ui.feature.opinions.LTopicDetailViewModel
import com.lokips.android.ui.feature.opinions.MyOpinionsContent
import com.lokips.android.ui.feature.opinions.MyOpinionsViewModel
import com.lokips.android.ui.feature.opinions.OpinionsContent
import com.lokips.android.ui.feature.opinions.OpinionsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.RobolectricTestRunner

/**
 * Headless renders of the Opinions screens for side-by-side review with the iOS
 * reference (`OpinionsViews.swift`). Opinions is light-only like iOS, so the
 * `_dark` captures (a dark app theme around it) must still come out light.
 */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class OpinionsScreenshotTest {

    private val now = System.currentTimeMillis()

    private fun topic(id: String, slug: String, description: String, count: Int, views: Int, days: Int, handle: String) = LTopic(
        id = id,
        slug = slug,
        name = "L.$slug",
        description = description,
        createdAt = now - days * 86_400_000L,
        opinionCount = count,
        views = views,
        creatorHandle = handle,
    )

    private val state = OpinionsViewModel.UiState(
        loaded = true,
        opinionId = "opinion7X9K2M",
        topics = listOf(
            topic("1", "delhiprotest2026", "Farmer protests near Jantar Mantar this week. What do you think about how the government is handling it? Share your take.", 247, 18_421, 3, "meera"),
            topic("2", "diwali2026", "Diwali plans, family drama, sweet recipes, or fireworks debate — whatever's on your mind this festival season.", 89, 6_401, 5, "diya"),
            topic("3", "workfromhome", "Is WFH still a thing in your company? Are they forcing you back? How's the fight going?", 512, 22_151, 7, "kabir"),
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                OpinionsContent(
                    ui = state,
                    onOpenDrawer = {}, onOpenMine = {}, onCreateTopic = {}, onOpenTopic = {}, onWrite = {},
                    onShare = {}, onToggleSave = {}, onOpenProfile = {}, onSeen = {}, onLoadMore = {},
                )
            }
        }
    }

    @Test
    fun opinions_light() = captureRoboImage("screenshots/opinions/opinions_light.png") { Frame(false) }

    @Test
    fun opinions_dark() = captureRoboImage("screenshots/opinions/opinions_dark.png") { Frame(true) }

    // ── Blank 65: vote triangles, votes-to-views spacing, compose identity ──

    private val diwali = state.topics[1]
    private val ref = OpinionTopicRef(diwali.id, diwali.slug, diwali.name, diwali.description)

    private fun opinion(id: String, author: String, text: String, up: Int, down: Int, views: Int, hours: Int, myVote: String? = null, saved: Boolean = false) =
        Opinion(
            id = id, topicId = diwali.id, authorOpinionId = author, text = text, avatarSeed = id,
            upvotes = up, downvotes = down, views = views, createdAt = now - hours * 3_600_000L,
            myVote = myVote, isSaved = saved, topic = ref,
        )

    private val threadOpinions = listOf(
        opinion("w1", "opnionK9J2V6", "Mom's kaju katli recipe just hits different. No shop can match it.", 145, 3, 5_102, 1, myVote = "up", saved = true),
        opinion("w2", "opnion7X9K2M", "The best part of Diwali is the four days before when nobody expects productivity.", 89, 4, 2_210, 7),
        opinion("w3", "opnionB8V3Q7", "Fireworks at 2am are not a tradition, they are a noise complaint.", 12, 30, 940, 20, myVote = "down"),
    )

    @Composable
    private fun Themed(dark: Boolean, content: @Composable () -> Unit) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) { content() }
        }
    }

    @Composable
    private fun Thread(dark: Boolean) = Themed(dark) {
        LTopicDetailContent(
            // The viewer created this topic, so the bar shows its ⋯ (Delete topic).
            ui = LTopicDetailViewModel.UiState(topic = diwali.copy(isMine = true), opinions = threadOpinions, opinionId = "opnion7X9K2M"),
            focusOpinionId = null,
            listState = rememberLazyListState(),
            onBack = {}, onCreateTopic = {}, onOpenProfile = {}, onShareTopic = {}, onToggleSaveTopic = {},
            onWrite = {}, onSeen = {}, onVote = { _, _ -> }, onShare = { _, _ -> }, onToggleSave = {},
            onDelete = {}, onReport = {}, onLoadMore = {},
        )
    }

    @Test
    fun opinion_thread_light() = captureRoboImage("screenshots/blank65/opinion_thread_light.png") { Thread(false) }

    @Test
    fun opinion_thread_dark() = captureRoboImage("screenshots/blank65/opinion_thread_dark.png") { Thread(true) }

    @Test
    fun my_opinions_light() = captureRoboImage("screenshots/blank65/my_opinions_light.png") {
        Themed(false) {
            MyOpinionsContent(
                ui = MyOpinionsViewModel.UiState(opinionId = "opnion7X9K2M", opinions = threadOpinions.take(2), loaded = true),
                onBack = {}, onOpenTopic = { _, _ -> }, onVote = { _, _ -> }, onShare = { _, _ -> },
                onToggleSave = {}, onDelete = {}, onLoadMore = {},
            )
        }
    }

    private val draft = "Honestly the sweets are the whole point. Kaju katli first, then everything else."

    @Test
    fun compose_opinion_light() = captureRoboImage("screenshots/blank65/compose_opinion_light.png") {
        Themed(false) {
            ComposeOpinionSheet(topic = diwali, opinionId = "opnion7X9K2M", posting = false, onDismiss = {}, onPost = { _, _ -> }, initialText = draft)
        }
    }

    /** No ID yet (`GET /opinions/me` still loading or failed, no session ID): no "null", no blank. */
    @Test
    fun compose_opinion_no_id_light() = captureRoboImage("screenshots/blank65/compose_opinion_no_id_light.png") {
        Themed(false) {
            ComposeOpinionSheet(topic = diwali, opinionId = null, posting = false, onDismiss = {}, onPost = { _, _ -> })
        }
    }

    /**
     * Typing: the sheet squeezed into the space a keyboard leaves. The identity
     * line stays pinned under the title while the body scrolls.
     */
    @Test
    fun compose_opinion_typing_light() = captureRoboImage("screenshots/blank65/compose_opinion_typing_light.png") {
        Themed(false) {
            Column(Modifier.fillMaxWidth().height(760.dp)) {
                Box(Modifier.fillMaxWidth().height(420.dp)) {
                    ComposeOpinionSheet(topic = diwali, opinionId = "opnion7X9K2M", posting = false, onDismiss = {}, onPost = { _, _ -> }, initialText = draft)
                }
                Box(Modifier.fillMaxSize().background(Color(0xFFD1D5DB)), contentAlignment = Alignment.Center) {
                    Text("keyboard", color = Color(0xFF6B7280))
                }
            }
        }
    }
}
