package com.lokips.android.screenshots

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RobolectricDeviceQualifiers
import com.github.takahirom.roborazzi.captureRoboImage
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubMember
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.model.ClubRole
import com.lokips.android.data.model.UserStub
import com.lokips.android.ui.feature.clubs.ClubAdminContent
import com.lokips.android.ui.feature.clubs.ClubAdminViewModel
import com.lokips.android.ui.theme.LokipsTheme
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Headless render of the Club Admin dashboard (Overview tab) for side-by-side review. */
@OptIn(ExperimentalRoborazziApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = RobolectricDeviceQualifiers.Pixel5)
class ClubAdminScreenshotTest {

    private val club = Club(
        id = "c1", name = "Compose Builders", slug = "compose-builders",
        description = "Android engineers shipping with Jetpack Compose.",
        category = "Technology", isPrivate = true, requiresApproval = true,
        avatar = null, banner = null, ownerId = "owner-1", memberCount = 12_480,
        createdAt = 1_710_000_000_000L, tags = listOf("android", "compose"),
    )

    private fun member(
        id: String,
        name: String,
        username: String,
        role: ClubRole,
        status: ClubMemberStatus,
        joinedAt: Long,
    ) = ClubMember(
        user = UserStub(id = id, name = name, username = username, avatar = null),
        role = role, status = status, joinedAt = joinedAt,
    )

    private val state = ClubAdminViewModel.UiState(
        club = club,
        members = listOf(
            member("owner-1", "Alex Johnson", "alexj", ClubRole.OWNER, ClubMemberStatus.ACTIVE, 1_710_100_000_000L),
            member("m2", "Priya Nair", "priya", ClubRole.ADMIN, ClubMemberStatus.ACTIVE, 1_712_100_000_000L),
            member("m3", "Diego Santos", "diego", ClubRole.MEMBER, ClubMemberStatus.ACTIVE, 1_714_100_000_000L),
            member("m4", "Mei Lin", "meilin", ClubRole.MEMBER, ClubMemberStatus.PENDING, 1_715_100_000_000L),
            member("m5", "Sam Carter", "samc", ClubRole.MEMBER, ClubMemberStatus.PENDING, 1_715_200_000_000L),
        ),
        postsCount = 89,
        currentUserId = "owner-1",
    )

    @Composable
    private fun Frame(dark: Boolean) {
        LokipsTheme(darkTheme = dark) {
            Column(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                ClubAdminContent(
                    ui = state,
                    onOpenProfile = {}, onApprove = {}, onDeny = {}, onMakeAdmin = {},
                    onMute = {}, onBan = {}, onRemove = {}, onTransferAdmin = {},
                    onDeleteClub = {}, onSaveClubInfo = { _, _, _, _ -> }, onSaveRules = {},
                    onSavePrivacy = {}, onPostAnnouncement = {}, onDeleteAnnouncement = {},
                )
            }
        }
    }

    @Test
    fun clubAdmin_light() = captureRoboImage("screenshots/phase7/club_admin_light.png") { Frame(false) }

    @Test
    fun clubAdmin_dark() = captureRoboImage("screenshots/phase7/club_admin_dark.png") { Frame(true) }
}
