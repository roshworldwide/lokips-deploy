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
import com.lokips.android.data.model.LTopicCreator
import com.lokips.android.ui.feature.opinions.OpinionsContent
import com.lokips.android.ui.feature.opinions.OpinionsViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Opinions (L.Topics) list for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class OpinionsScreenshotTest {

    private fun topic(id: String, title: String, body: String?, count: Int, name: String, verified: Boolean = false) = LTopic(
        id = id, title = title, body = body, createdAt = 1_710_000_000_000L, opinionsCount = count,
        creator = LTopicCreator(id = "u$id", name = name, username = name.lowercase().replace(" ", ""), isVerified = verified),
    )

    private val state = OpinionsViewModel.UiState(
        opinionId = "opinion7k2m9x",
        topics = listOf(
            topic("1", "Should juniors learn Compose before Views?", "Asking for a bootcamp curriculum. Be honest.", 42, "Priya Shah", verified = true),
            topic("2", "Remote vs office for early-stage startups", null, 7, "Arjun Mehta"),
            topic("3", "Is ₹999/month fair for a dev-tools SaaS in India?", "Solo founder, B2B, 40 paying users so far.", 1, "Neha Rao"),
        ),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                OpinionsContent(
                    ui = state,
                    onOpenDrawer = {}, onNewTopic = {}, onSelectTab = {}, onOpenTopic = {}, onLoadMore = {},
                )
            }
        }
    }

    @Test
    fun opinions_light() = captureRoboImage("screenshots/opinions/opinions_light.png") { Frame(false) }

    @Test
    fun opinions_dark() = captureRoboImage("screenshots/opinions/opinions_dark.png") { Frame(true) }
}
