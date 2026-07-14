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
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.ui.app.LocalAccountBlockStore
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.profile.ProfileContent
import com.lokips.android.ui.feature.profile.ProfileViewModel
import com.lokips.android.ui.feature.profile.ProfileTab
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

/** Headless render of a populated profile (header + Posts tab, Phase 7) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ProfileScreenshotTest {

    private val createdAt = 1_750_000_000_000L

    private val user = User(
        id = "u1", name = "Christy Flatley", username = "christy", email = "c@lokips.com",
        bio = "Android & iOS engineer. Building Lokips. Coffee, code, and clean diffs.",
        avatar = null, banner = null, type = UserType.INDIVIDUAL, isVerified = true,
        isOnboarded = true, allowMessages = true, emailVerified = true,
        joinedDate = "2025-01-01", createdAt = 1_710_000_000_000L,
        currentRole = "Mobile Lead", professionalCompany = "Lokips", location = "Bengaluru",
        website = "https://lokips.com", openToWork = true, isHiring = false,
        subscriptionTier = SubscriptionTier.PORTFOLIO, followers = 1240, following = 318,
        interests = emptyList(), followingList = emptyList(),
    )

    private fun post(id: String, content: String, media: List<String> = emptyList()) = Post(
        id = id, userId = user.id, authorName = user.name, authorHandle = user.username,
        authorAvatar = null, content = content, media = media,
        mediaType = if (media.isEmpty()) null else PostMediaType.IMAGE,
        hashtags = listOf("Android"),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = createdAt,
        likes = 128, reposts = 12, comments = 34, shares = 3, impressions = 5_400,
    )

    private val posts = listOf(
        post("p1", "Just shipped the profile screen for Android — pixel-parity with web and iOS. Huge diff, clean review. 🚀"),
        post("p2", "Roborazzi headless renders are a game-changer for cross-platform visual QA. No emulator needed."),
    )

    private val ui = ProfileViewModel.UiState(
        user = user,
        isLoadingProfile = false,
        isFollowing = false,
        followersCount = user.followers,
        tab = ProfileTab.POSTS,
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
                    ProfileContent(
                        username = user.username,
                        ui = ui,
                        posts = posts,
                        reposts = emptyList(),
                        currentUserId = "someone-else",
                    )
                }
            }
        }
    }

    @Test
    fun profile_light() = captureRoboImage("screenshots/phase7/profile_light.png") { Frame(false) }

    @Test
    fun profile_dark() = captureRoboImage("screenshots/phase7/profile_dark.png") { Frame(true) }
}
