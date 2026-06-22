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
import com.lokips.android.ui.feature.profile.ProfileHeader
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the profile header (Phase 2) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ProfileHeaderScreenshotTest {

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

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ProfileHeader(
                    user = user, isFollowing = false, followersCount = user.followers,
                    followPending = false, isVerifying = false, isSelf = false,
                    onOpenFollowers = {}, onOpenFollowing = {}, onOpenProfileViews = {},
                    onOpenEdit = {}, onFollow = {}, onVerify = {}, onMessage = {},
                )
            }
        }
    }

    @Test
    fun profileHeader_light() = captureRoboImage("screenshots/phase2/profile_header_light.png") { Frame(false) }

    @Test
    fun profileHeader_dark() = captureRoboImage("screenshots/phase2/profile_header_dark.png") { Frame(true) }
}
