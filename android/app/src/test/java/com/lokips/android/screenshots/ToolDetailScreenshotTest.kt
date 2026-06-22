package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Tool
import com.lokips.android.ui.feature.tools.ToolDetailContent
import com.lokips.android.ui.feature.tools.ToolDetailTab
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Tool detail (Overview tab) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ToolDetailScreenshotTest {

    private val tool = Tool(
        id = "t1", ownerId = "u1", name = "Loki UI Kit", slug = "loki-ui-kit",
        tagline = "A drop-in Compose component library matching the Lokips design system.",
        description = "Buttons, cards, fields, avatars, badges — fully themed to the Lokips tokens, " +
            "dark-mode ready, and battle-tested across the app. Ships with previews and a sample app.",
        category = "Developer", image = null, websiteUrl = "https://lokips.com/loki-ui",
        priceInr = 1999, isPublished = true, createdAt = 1_710_000_000_000L,
        tags = listOf("compose", "design-system", "android"),
        publisherName = "Christy Flatley", publisherHandle = "christy", publisherAvatar = null,
        likes = 342, saves = 128, comments = 24, isLiked = true, isSaved = false,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ToolDetailContent(
                    tool = tool, comments = emptyList(), collaborators = emptyList(), versions = emptyList(),
                    selectedTab = ToolDetailTab.OVERVIEW, isOwner = false,
                    newComment = "", isPostingComment = false,
                    onSelectTab = {}, onToggleLike = {}, onToggleSave = {}, onTryNow = {}, onShare = {},
                    onOpenPublisher = {}, onSendMessage = {}, onCollaborate = {},
                    onCommentChange = {}, onPostComment = {},
                )
            }
        }
    }

    @Test
    fun toolDetail_light() = captureRoboImage("screenshots/phase3/tool_detail_light.png") { Frame(false) }

    @Test
    fun toolDetail_dark() = captureRoboImage("screenshots/phase3/tool_detail_dark.png") { Frame(true) }
}
