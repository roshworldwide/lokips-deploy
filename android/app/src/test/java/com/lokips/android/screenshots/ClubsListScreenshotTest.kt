package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.ui.feature.clubs.ClubsListContent
import com.lokips.android.ui.feature.clubs.ClubsListViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Clubs discovery list for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ClubsListScreenshotTest {

    private fun club(
        id: String,
        name: String,
        slug: String,
        description: String,
        category: String,
        memberCount: Int,
        tags: List<String>,
        isMember: Boolean? = null,
        memberStatus: ClubMemberStatus? = null,
        requiresApproval: Boolean = false,
        isPrivate: Boolean = false,
        isVerified: Boolean = false,
        activityLevel: String? = "high",
    ) = Club(
        id = id, name = name, slug = slug, description = description,
        category = category, isPrivate = isPrivate, requiresApproval = requiresApproval,
        avatar = null, banner = null, ownerId = "owner-$id", memberCount = memberCount,
        createdAt = 1_710_000_000_000L, tags = tags,
        activityLevel = activityLevel, isVerified = isVerified,
        isMember = isMember, memberStatus = memberStatus,
    )

    private val state = ClubsListViewModel.UiState(
        clubs = listOf(
            club(
                "1", "Compose Builders", "compose-builders",
                "Android engineers shipping with Jetpack Compose. Share components, patterns and ship faster.",
                "Technology", 12_480, listOf("android", "compose", "kotlin"),
                isVerified = true, activityLevel = "high",
            ),
            club(
                "2", "Indie Founders", "indie-founders",
                "Bootstrappers building profitable products. Weekly accountability threads and revenue reviews.",
                "Business", 3_920, listOf("startups", "saas"),
                isMember = true, memberStatus = ClubMemberStatus.ACTIVE, activityLevel = "medium",
            ),
            club(
                "3", "Pixel Art Studio", "pixel-art",
                "A cosy corner for pixel artists — daily prompts, palette swaps and feedback.",
                "Art", 856, listOf("pixelart", "design"),
                requiresApproval = true, isPrivate = true,
                memberStatus = ClubMemberStatus.PENDING, activityLevel = "low",
            ),
            club(
                "4", "Speedrun League", "speedrun-league",
                "Frame-perfect runs, route optimisation and world-record chatter.",
                "Gaming", 6_310, listOf("gaming", "esports"),
                requiresApproval = true, activityLevel = "high",
            ),
        ),
        query = "",
        category = "",
        currentUserId = null,
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Box(Modifier.fillMaxWidth().background(LokipsTheme.colors.background)) {
                ClubsListContent(
                    ui = state,
                    categories = listOf(
                        "All", "Technology", "Business", "Art", "Gaming", "Sports",
                    ),
                    onOpenClub = {}, onCreateClub = {}, onManageClub = {}, onOpenDrawer = {},
                    onQueryChange = {}, onCategorySelect = {}, onToggleJoin = {}, onRetry = {},
                )
            }
        }
    }

    @Test
    fun clubsList_light() = captureRoboImage("screenshots/phase7/clubs_list_light.png") { Frame(false) }

    @Test
    fun clubsList_dark() = captureRoboImage("screenshots/phase7/clubs_list_dark.png") { Frame(true) }
}
