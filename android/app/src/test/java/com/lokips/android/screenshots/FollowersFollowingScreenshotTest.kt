package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.feature.profile.FollowTab
import com.lokips.android.ui.feature.profile.FollowersFollowingContent
import com.lokips.android.ui.feature.profile.FollowersFollowingViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the followers/following list (Phase 7) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class FollowersFollowingScreenshotTest {

    private fun user(
        id: String,
        name: String,
        username: String,
        bio: String,
        verified: Boolean = false,
        followers: Int = 0,
        following: Int = 0,
    ) = User(
        id = id, name = name, username = username, email = "$username@lokips.com", bio = bio,
        type = UserType.INDIVIDUAL, isVerified = verified, joinedDate = "2025-01-01",
        createdAt = 1_710_000_000_000L, subscriptionTier = SubscriptionTier.FREE,
        followers = followers, following = following, interests = emptyList(), followingList = emptyList(),
    )

    private val owner = user("u1", "Christy Flatley", "christy", "Building Lokips.", followers = 1240, following = 318)

    private val followers = listOf(
        user("u2", "Alex Johnson", "alexj", "iOS engineer. SwiftUI enthusiast. Coffee-driven.", verified = true),
        user("u3", "Priya Nair", "priyacodes", "Full-stack dev · ML tinkerer · open-source maintainer."),
        user("u4", "Marcus Lee", "marcusbuilds", "Founder @ Nimbus. Shipping small things fast."),
        user("u5", "Sofia Martins", "sofiam", "Product designer. I care about spacing.", verified = true),
        user("u6", "Devon Carter", "devon", "Backend @ scale. Postgres, Go, and long walks."),
    )

    private val state = FollowersFollowingViewModel.UiState(
        loading = false,
        profileUser = owner,
        followers = followers,
        following = emptyList(),
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                FollowersFollowingContent(
                    ui = state,
                    showRequests = false,
                    canSee = true,
                    initialTab = FollowTab.FOLLOWERS,
                )
            }
        }
    }

    @Test
    fun followers_light() = captureRoboImage("screenshots/phase7/followers_following_light.png") { Frame(false) }

    @Test
    fun followers_dark() = captureRoboImage("screenshots/phase7/followers_following_dark.png") { Frame(true) }
}
