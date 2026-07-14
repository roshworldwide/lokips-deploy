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
import com.lokips.android.ui.feature.auth.OnboardingContent
import com.lokips.android.ui.feature.auth.OnboardingStep
import com.lokips.android.ui.feature.auth.OnboardingUiState
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless renders of the two-step post-signup onboarding (interests + follow). */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class OnboardingScreenshotTest {

    private fun user(id: String, name: String, username: String, bio: String, verified: Boolean = false) = User(
        id = id, name = name, username = username, email = "$username@example.com",
        bio = bio, avatar = null, type = UserType.INDIVIDUAL, isVerified = verified,
        joinedDate = "2021-03-01", createdAt = 1_614_556_800_000L,
        subscriptionTier = if (verified) SubscriptionTier.PORTFOLIO else SubscriptionTier.FREE,
        followers = 4_820, following = 312,
        interests = emptyList(), followingList = emptyList(),
    )

    private val interestsState = OnboardingUiState(
        step = OnboardingStep.INTERESTS,
        selectedInterests = setOf("AI & ML", "Web Dev", "Design", "Startups", "Gaming"),
    )

    private val followState = OnboardingUiState(
        step = OnboardingStep.FOLLOW,
        suggestedUsers = listOf(
            user("u1", "Alex Johnson", "alexj", "Product designer crafting delightful interfaces.", verified = true),
            user("u2", "Priya Menon", "priyam", "Design systems lead. Building accessible UI."),
            user("u3", "Marcus Lee", "marcusl", "Indie hacker. Shipping side projects weekly."),
            user("u4", "Sofia Rossi", "sofiar", "ML engineer. NLP and recommender systems."),
        ),
        followedUserIds = setOf("u1", "u3"),
    )

    @Composable
    private fun Frame(dark: Boolean, state: OnboardingUiState) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                OnboardingContent(
                    state = state,
                    onToggleInterest = {},
                    onToggleFollow = {},
                    onPrimary = {},
                )
            }
        }
    }

    @Test
    fun onboarding_interests_light() = captureRoboImage("screenshots/phase7/onboarding_interests_light.png") { Frame(false, interestsState) }

    @Test
    fun onboarding_interests_dark() = captureRoboImage("screenshots/phase7/onboarding_interests_dark.png") { Frame(true, interestsState) }

    @Test
    fun onboarding_follow_light() = captureRoboImage("screenshots/phase7/onboarding_follow_light.png") { Frame(false, followState) }

    @Test
    fun onboarding_follow_dark() = captureRoboImage("screenshots/phase7/onboarding_follow_dark.png") { Frame(true, followState) }
}
