package com.lokips.android.ui.app

import com.lokips.android.ui.components.iconClickable
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Bookmark
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.NorthEast
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.CurrencyRupee
import androidx.compose.material.icons.outlined.Diamond
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.People
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.SmartDisplay
import androidx.compose.material.icons.outlined.WorkspacePremium
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import com.lokips.android.R
import androidx.compose.ui.unit.dp
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.InnovationRoute
import com.lokips.android.core.navigation.MessagesRoute
import com.lokips.android.core.common.FeatureFlags
import com.lokips.android.core.navigation.PremiumRoute
import com.lokips.android.core.navigation.ProfileSelfRoute
import com.lokips.android.core.navigation.AnalyticsProRoute
import com.lokips.android.core.navigation.HelpCentreRoute
import com.lokips.android.core.navigation.RevenueAnalyticsRoute
import com.lokips.android.core.navigation.ReferRoute
import com.lokips.android.core.navigation.SavedRoute
import com.lokips.android.core.navigation.ScheduledPostsRoute
import com.lokips.android.core.navigation.SocialRoute
import com.lokips.android.core.navigation.ToolsRoute
import com.lokips.android.core.navigation.VideosRoute
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.store.SavedAccount
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.feature.settings.settingsDestination
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.ThemeMode
import com.lokips.android.ui.theme.LokipsType

/**
 * Left navigation drawer — port of iOS `NavDrawer` (web `LogoDropdownMenu`): logo
 * + close header, a profile row, the 10 nav items in web order, a "More" submenu
 * popup (Saved/Ads/Innovation/Dashboard/Help Centre), Settings & Privacy, and Log
 * out. This is the app's primary navigation (no bottom tab bar).
 */
@Composable
fun NavDrawer(
    userName: String,
    userHandle: String,
    userAvatar: String?,
    userIsVerified: Boolean = false,
    userTier: SubscriptionTier = SubscriptionTier.FREE,
    onNavigate: (Any) -> Unit,
    onSignOut: () -> Unit,
    onClose: () -> Unit,
    otherAccounts: List<SavedAccount> = emptyList(),
    onSwitchAccount: (String) -> Unit = {},
    onAddAccount: (() -> Unit)? = null,
    onCreateAccount: (() -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    Surface(color = colors.background, modifier = Modifier.fillMaxHeight().width(320.dp)) {
        Column(Modifier.fillMaxHeight()) {
            // Header: logo + close
            Row(
                modifier = Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Lokips", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    Icon(Icons.Filled.Close, "Close", tint = colors.ink, modifier = Modifier.size(20.dp).iconClickable { onClose() })
                }
            }
            HorizontalDivider(color = colors.border)

            // Profile row + account-management menu (web: LogoDropdownMenu profile section)
            ProfileSection(
                userName = userName,
                userHandle = userHandle,
                userAvatar = userAvatar,
                userIsVerified = userIsVerified,
                userTier = userTier,
                otherAccounts = otherAccounts,
                onOpenProfile = { onNavigate(ProfileSelfRoute) },
                onSwitchAccount = onSwitchAccount,
                onAddAccount = onAddAccount,
                onCreateAccount = onCreateAccount,
                onClose = onClose,
            )
            HorizontalDivider(color = colors.border)

            Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
                DrawerRow(Icons.Outlined.People, "Social") { onNavigate(SocialRoute) }
                // Same circle-play icon as the Social bottom bar's Clips.
                DrawerRow(LokipsIcons.CirclePlay, "Clips") { onNavigate(VideosRoute()) }
                DrawerRow(Icons.Outlined.Public, "Web Network") { onNavigate(ToolsRoute) }
                DrawerRow(LokipsIcons.MessageCircle, "Messages") { onNavigate(MessagesRoute) }
                DrawerRow(Icons.Outlined.Person, "Profile") { onNavigate(ProfileSelfRoute) }
                DrawerRow(Icons.Outlined.Schedule, "Scheduled Posts") { onNavigate(ScheduledPostsRoute) }
                DrawerRow(Icons.Outlined.Notifications, "Notifications") { onNavigate(ActivityRoute) }
                DrawerRow(Icons.Outlined.Diamond, "Executive Room") { onNavigate(PremiumRoute) }
                // Services' row was replaced by Developer Consult (handoff 27 Oct 2026, item 8);
                // its screens stay reachable through ServicesListRoute.
                DeveloperConsultRow(onClose)
                // Refer & User Fest — above "More", per the owner (4 Nov 2026).
                // The pack's A13 said "directly below Developer Consult", which
                // is the same slot. Hidden until `refer_v1` is on, because the
                // hub's endpoints are not built yet.
                val referContext = androidx.compose.ui.platform.LocalContext.current
                if (remember { FeatureFlags.isOn(referContext, FeatureFlags.Flag.REFER_V1) }) {
                    DrawerRow(LokipsIcons.ReferGift, "Refer & User Fest") { onNavigate(ReferRoute) }
                }
                MoreRow(onNavigate)
            }

            HorizontalDivider(color = colors.border)
            // Light/dark switch (ui/theme/ThemeMode) — remembered across launches.
            val themeContext = androidx.compose.ui.platform.LocalContext.current
            DrawerRow(
                if (colors.isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                if (colors.isDark) "Light mode" else "Dark mode",
                labelSize = 16,
            ) { ThemeMode.set(themeContext, !colors.isDark) }
            // `settings_v2` on: the new page, until the server turns out to have no settings endpoint.
            DrawerRow(Icons.Outlined.Settings, "Settings & Privacy", labelSize = 16) {
                onNavigate(settingsDestination(themeContext))
            }
            HorizontalDivider(color = colors.border)
            Row(
                modifier = Modifier.fillMaxWidth().clickable { onSignOut() }.padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(Icons.AutoMirrored.Filled.Logout, null, tint = colors.error, modifier = Modifier.size(22.dp))
                Text("Log out @$userHandle", style = LokipsType.sans(14, FontWeight.Medium), color = colors.error)
            }
        }
    }
}

/**
 * Profile row with a trailing MoreHoriz toggle that expands an account-management
 * menu — mirrors web `LogoDropdownMenu` (mobile drawer): other signed-in accounts
 * (tap to switch), 'Add an existing account', and 'Create a new account'.
 */
@Composable
private fun ProfileSection(
    userName: String,
    userHandle: String,
    userAvatar: String?,
    userIsVerified: Boolean,
    userTier: SubscriptionTier,
    otherAccounts: List<SavedAccount>,
    onOpenProfile: () -> Unit,
    onSwitchAccount: (String) -> Unit,
    onAddAccount: (() -> Unit)?,
    onCreateAccount: (() -> Unit)?,
    onClose: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    var showAccountMenu by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth().padding(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(
                modifier = Modifier.weight(1f).clickable { onOpenProfile() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                UserAvatar(userName, userAvatar, size = 48.dp)
                Column {
                    NameWithBadges(userName, userIsVerified, userTier, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
                    Text("@$userHandle", style = LokipsType.sans(14), color = colors.muted, maxLines = 1)
                }
            }
            Icon(
                Icons.Outlined.MoreHoriz,
                contentDescription = "Account options",
                tint = colors.ink,
                modifier = Modifier.size(16.dp).iconClickable { showAccountMenu = !showAccountMenu },
            )
        }

        if (showAccountMenu) {
            HorizontalDivider(color = colors.border, modifier = Modifier.padding(top = 12.dp))
            Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                // Other signed-in accounts — tap to switch (SessionManager.switchAccount)
                otherAccounts.forEach { account ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showAccountMenu = false; onClose(); onSwitchAccount(account.id) }
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        UserAvatar(account.name, account.avatar, size = 32.dp)
                        Column {
                            NameWithBadges(account.name, account.isVerified, account.tier, style = LokipsType.sans(14, FontWeight.Medium), color = colors.ink)
                            Text("@${account.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                        }
                    }
                }
                if (otherAccounts.isNotEmpty()) HorizontalDivider(color = colors.border)
                AccountActionRow(Icons.Filled.Add, "Add an existing account") {
                    showAccountMenu = false
                    onClose()
                    onAddAccount?.invoke() ?: toast.show("Log out to add another account")
                }
                AccountActionRow(Icons.Outlined.Group, "Create a new account") {
                    showAccountMenu = false
                    onClose()
                    onCreateAccount?.invoke() ?: toast.show("Log out to create a new account")
                }
            }
        }
    }
}

@Composable
private fun AccountActionRow(icon: ImageVector, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = colors.ink, modifier = Modifier.size(20.dp))
        Text(label, style = LokipsType.sans(14, FontWeight.Medium), color = colors.ink)
    }
}

@Composable
private fun DrawerRow(icon: ImageVector, label: String, labelSize: Int = 20, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Icon(icon, contentDescription = null, tint = colors.ink, modifier = Modifier.size(24.dp))
        Text(label, style = LokipsType.sans(labelSize, FontWeight.Medium), color = colors.ink)
    }
}

/** Lokips's sister site; the UTM tags are how developerhelp sees where its visitors came from. */
internal const val DEVELOPER_CONSULT_URL =
    "https://developerhelp.lokips.com/?utm_source=lokips_app&utm_medium=side_menu&utm_campaign=developer_consult"

/** A DrawerRow that leaves the app: closes the drawer and opens developerhelp in a Custom Tab. */
@Composable
private fun DeveloperConsultRow(onClose: () -> Unit) {
    val colors = LokipsTheme.colors
    val context = androidx.compose.ui.platform.LocalContext.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClickLabel = "Opens developerhelp.lokips.com", role = Role.Button) {
                onClose()
                val uri = Uri.parse(DEVELOPER_CONSULT_URL)
                runCatching {
                    CustomTabsIntent.Builder()
                        .setShowTitle(true)
                        .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(0xFFFFFFFF.toInt()).build())
                        .build()
                        .launchUrl(context, uri)
                }.recoverCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            }
            .semantics { stateDescription = "Opens developerhelp.lokips.com" }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Icon(ImageVector.vectorResource(R.drawable.ic_developer_consult), contentDescription = null, tint = colors.ink, modifier = Modifier.size(24.dp))
        Text("Developer Consult", style = LokipsType.sans(20, FontWeight.Medium), color = colors.ink, modifier = Modifier.weight(1f))
        Icon(Icons.Outlined.NorthEast, contentDescription = null, tint = colors.muted, modifier = Modifier.size(14.dp))
    }
}

@Composable
private fun MoreRow(onNavigate: (Any) -> Unit) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier.fillMaxWidth().clickable { open = true }.padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Icon(Icons.Outlined.MoreHoriz, contentDescription = null, tint = colors.ink, modifier = Modifier.size(24.dp))
        Text("More", style = LokipsType.sans(20, FontWeight.Medium), color = colors.ink)
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            MoreItem(Icons.Outlined.Bookmark, "Saved") { open = false; onNavigate(SavedRoute) }
            MoreItem(LokipsIcons.Megaphone, "Ads Office") { open = false; onNavigate(AdsRoute) }
            // MoreItem(Icons.Outlined.SmartDisplay, "Innovation") { open = false; onNavigate(InnovationRoute) } // temporarily hidden
            MoreItem(Icons.Outlined.CurrencyRupee, "Dashboard") { open = false; onNavigate(AnalyticsProRoute) }
            MoreItem(Icons.Outlined.CurrencyRupee, "Revenue") { open = false; onNavigate(RevenueAnalyticsRoute) }
            MoreItem(Icons.AutoMirrored.Outlined.HelpOutline, "Help & support") { open = false; onNavigate(HelpCentreRoute()) }
        }
    }
}

@Composable
private fun MoreItem(icon: ImageVector, label: String, onClick: () -> Unit) {
    DropdownMenuItem(
        // Same type as the drawer rows it drops down from (DrawerRow).
        leadingIcon = { Icon(icon, null, tint = LokipsTheme.colors.ink, modifier = Modifier.size(24.dp)) },
        text = { Text(label, style = LokipsType.sans(20, FontWeight.Medium), color = LokipsTheme.colors.ink) },
        onClick = onClick,
    )
}
