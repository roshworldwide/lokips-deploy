package com.lokips.android.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Work
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.ClubsRoute
import com.lokips.android.core.navigation.CompaniesRoute
import com.lokips.android.core.navigation.InnovationRoute
import com.lokips.android.core.navigation.JobsRoute
import com.lokips.android.core.navigation.ManageProjectsRoute
import com.lokips.android.core.navigation.MessagesRoute
import com.lokips.android.core.navigation.PayoutsRoute
import com.lokips.android.core.navigation.PremiumRoute
import com.lokips.android.core.navigation.ProfileSelfRoute
import com.lokips.android.core.navigation.RevenueAnalyticsRoute
import com.lokips.android.core.navigation.SavedRoute
import com.lokips.android.core.navigation.SearchRoute
import com.lokips.android.core.navigation.SettingsRoute
import com.lokips.android.core.navigation.SocialRoute
import com.lokips.android.core.navigation.SupportRoute
import com.lokips.android.core.navigation.ToolsRoute
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Left navigation drawer — the Android parallel of iOS `NavDrawer` + the profile
 * overflow menu. Groups: sections, Explore, You, Library, App, + Sign out. This
 * is the app's primary navigation (there is no bottom tab bar).
 */
@Composable
fun NavDrawer(
    userName: String,
    userHandle: String,
    userAvatar: String?,
    onNavigate: (Any) -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Surface(color = colors.background, modifier = modifier.fillMaxHeight().fillMaxWidth(0.85f)) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth().padding(20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                UserAvatar(name = userName, imageUrl = userAvatar, size = 48.dp)
                Column {
                    Text(userName, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
                    Text("@$userHandle", style = LokipsType.sans(14), color = colors.muted)
                }
            }
            HorizontalDivider(color = colors.border)

            DrawerRow(Icons.Filled.Home, "Home") { onNavigate(SocialRoute) }
            DrawerRow(Icons.Filled.Search, "Search") { onNavigate(SearchRoute) }
            DrawerRow(Icons.Filled.Email, "Messages") { onNavigate(MessagesRoute) }
            DrawerRow(Icons.Filled.Notifications, "Activity") { onNavigate(ActivityRoute) }
            DrawerRow(Icons.Filled.Person, "Profile") { onNavigate(ProfileSelfRoute) }

            SectionLabel("Explore")
            DrawerRow(Icons.Filled.Groups, "Clubs") { onNavigate(ClubsRoute) }
            DrawerRow(Icons.Filled.Work, "Work") { onNavigate(JobsRoute) }
            DrawerRow(Icons.Filled.Build, "Services") { onNavigate(ToolsRoute) }
            DrawerRow(Icons.Filled.Lightbulb, "Innovation") { onNavigate(InnovationRoute) }

            SectionLabel("You")
            DrawerRow(Icons.Filled.GridView, "Manage projects") { onNavigate(ManageProjectsRoute) }
            DrawerRow(Icons.Filled.Business, "My companies") { onNavigate(CompaniesRoute) }
            DrawerRow(Icons.Filled.Campaign, "Ads Office") { onNavigate(AdsRoute) }
            DrawerRow(Icons.Filled.BarChart, "Revenue & Analytics") { onNavigate(RevenueAnalyticsRoute) }
            DrawerRow(Icons.Filled.AccountBalance, "Payouts") { onNavigate(PayoutsRoute) }
            DrawerRow(Icons.Filled.WorkspacePremium, "Premium") { onNavigate(PremiumRoute) }

            SectionLabel("Library")
            DrawerRow(Icons.Filled.Bookmark, "Saved") { onNavigate(SavedRoute) }

            SectionLabel("App")
            DrawerRow(Icons.Filled.Settings, "Settings") { onNavigate(SettingsRoute) }
            DrawerRow(Icons.AutoMirrored.Filled.HelpOutline, "Help & Support") { onNavigate(SupportRoute) }

            HorizontalDivider(color = colors.border, modifier = Modifier.padding(vertical = 8.dp))
            DrawerRow(Icons.AutoMirrored.Filled.Logout, "Sign out", tint = colors.error, onClick = onSignOut)
        }
    }
}

@Composable
private fun DrawerRow(
    icon: ImageVector,
    label: String,
    tint: Color? = null,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val color = tint ?: colors.ink
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
        Text(label, style = LokipsType.sans(16, FontWeight.Medium), color = color)
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        style = LokipsType.sans(12, FontWeight.SemiBold),
        color = LokipsTheme.colors.muted,
        modifier = Modifier.padding(start = 20.dp, top = 16.dp, bottom = 4.dp),
    )
}
