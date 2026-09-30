package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.LTopic
import com.lokips.android.ui.feature.opinions.OpinionsContent
import com.lokips.android.ui.feature.opinions.OpinionsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.RobolectricTestRunner

/** Headless render of the Opinions home (L.Topic cards) for side-by-side review with the prototype. */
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
}
