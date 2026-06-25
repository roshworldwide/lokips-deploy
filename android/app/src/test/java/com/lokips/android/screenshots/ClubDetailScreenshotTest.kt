package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.core.common.Haptics
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubRole
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.clubs.ClubDetailContent
import com.lokips.android.ui.feature.clubs.ClubDetailTab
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

/** Headless render of the Club detail (About tab) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ClubDetailScreenshotTest {

    private val club = Club(
        id = "c1", name = "Compose Builders", slug = "compose-builders",
        description = "A community for Android engineers shipping with Jetpack Compose. " +
            "Share components, patterns, and ship faster together.",
        category = "Developer", isPrivate = false, requiresApproval = false,
        avatar = null, banner = null, ownerId = "u1", memberCount = 1240,
        createdAt = 1_710_000_000_000L, tags = listOf("android", "compose", "kotlin"),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        val store = FeedStore(
            mockk<PostRepository>(relaxed = true),
            object : Haptics { override fun lightTap() {} },
            CoroutineScope(Dispatchers.Unconfined),
        )
        LokipsTheme(darkTheme = dark) {
            CompositionLocalProvider(
                LocalFeedStore provides store,
                LocalCurrentUser provides null,
                LocalAccountBlockStore provides AccountBlockStore(RuntimeEnvironment.getApplication(), Json {}),
                LocalToastController provides ToastController(),
            ) {
                Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                    ClubDetailContent(
                        club = club, isMember = true, memberRole = ClubRole.MEMBER,
                        members = emptyList(), posts = emptyList(),
                        selectedTab = ClubDetailTab.ABOUT, isMutating = false, isOwnerSelf = false,
                        onSelectTab = {}, onJoin = {}, onLeave = {}, onOpenAdmin = {},
                        onOpenProfile = {}, onOpenPost = {}, onComposeInClub = {},
                    )
                }
            }
        }
    }

    @Test
    fun clubDetail_light() = captureRoboImage("screenshots/phase3/club_detail_light.png") { Frame(false) }

    @Test
    fun clubDetail_dark() = captureRoboImage("screenshots/phase3/club_detail_dark.png") { Frame(true) }
}
