package com.lokips.android.ui.app

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.ClubsRoute
import com.lokips.android.core.navigation.CompaniesRoute
import com.lokips.android.core.navigation.HashtagRoute
import com.lokips.android.core.navigation.InnovationRoute
import com.lokips.android.core.navigation.JobsRoute
import com.lokips.android.core.navigation.ManageProjectsRoute
import com.lokips.android.core.navigation.MessagesRoute
import com.lokips.android.core.navigation.PayoutsRoute
import com.lokips.android.core.navigation.PostDetailRoute
import com.lokips.android.core.navigation.PremiumRoute
import com.lokips.android.core.navigation.ProfileRoute
import com.lokips.android.core.navigation.ProfileSelfRoute
import com.lokips.android.core.navigation.RevenueAnalyticsRoute
import com.lokips.android.core.navigation.SavedRoute
import com.lokips.android.core.navigation.SearchRoute
import com.lokips.android.core.navigation.SettingsRoute
import com.lokips.android.core.navigation.SocialRoute
import com.lokips.android.core.navigation.SupportRoute
import com.lokips.android.core.navigation.ToolsRoute
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.launch

/**
 * Signed-in app shell — the Android parallel of iOS `MainTabView`: a left
 * [ModalNavigationDrawer] and a top bar with a hamburger, and crucially NO bottom
 * tab bar. The five sections + the drawer's "more" destinations all live in one
 * NavHost. Feature screens are Phase-0 stubs.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScaffold(
    userName: String,
    userHandle: String,
    userAvatar: String?,
    onSignOut: () -> Unit,
) {
    val navController = rememberNavController()
    val drawerState = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            NavDrawer(
                userName = userName,
                userHandle = userHandle,
                userAvatar = userAvatar,
                onNavigate = { route ->
                    scope.launch { drawerState.close() }
                    navController.navigate(route) { launchSingleTop = true }
                },
                onSignOut = {
                    scope.launch { drawerState.close() }
                    onSignOut()
                },
            )
        },
    ) {
        Scaffold(
            containerColor = LokipsTheme.colors.background,
            topBar = {
                TopAppBar(
                    title = { Text("Lokips", style = LokipsType.sans(20, FontWeight.Bold), color = LokipsTheme.colors.ink) },
                    navigationIcon = {
                        IconButton(onClick = { scope.launch { drawerState.open() } }) {
                            Icon(Icons.Filled.Menu, contentDescription = "Open navigation", tint = LokipsTheme.colors.ink)
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = LokipsTheme.colors.background),
                )
            },
        ) { padding ->
            NavHost(
                navController = navController,
                startDestination = SocialRoute,
                modifier = Modifier.fillMaxSize().padding(padding),
            ) {
                composable<SocialRoute> { StubScreen("Social Feed", "Phase 1") }
                composable<SearchRoute> { StubScreen("Search", "Phase 2") }
                composable<MessagesRoute> { StubScreen("Messages", "Phase 2") }
                composable<ActivityRoute> { StubScreen("Notifications", "Phase 2") }
                composable<ProfileSelfRoute> { StubScreen("Profile", "Phase 2") }
                composable<PostDetailRoute> { StubScreen("Post detail", "Phase 1") }
                composable<ProfileRoute> { StubScreen("Profile", "Phase 2") }
                composable<HashtagRoute> { StubScreen("Hashtag", "Phase 1") }
                composable<ClubsRoute> { StubScreen("Clubs", "Phase 3") }
                composable<JobsRoute> { StubScreen("Work", "Phase 3") }
                composable<ToolsRoute> { StubScreen("Services", "Phase 3") }
                composable<InnovationRoute> { StubScreen("Innovation", "Phase 4") }
                composable<ManageProjectsRoute> { StubScreen("Manage projects", "Phase 3") }
                composable<CompaniesRoute> { StubScreen("My companies", "Phase 3") }
                composable<AdsRoute> { StubScreen("Ads Office", "Phase 4") }
                composable<RevenueAnalyticsRoute> { StubScreen("Revenue & Analytics", "Phase 4") }
                composable<PayoutsRoute> { StubScreen("Payouts", "Phase 4") }
                composable<PremiumRoute> { StubScreen("Premium", "Phase 4") }
                composable<SavedRoute> { StubScreen("Saved", "Phase 4") }
                composable<SettingsRoute> { StubScreen("Settings", "Phase 4") }
                composable<SupportRoute> { StubScreen("Help & Support", "Phase 4") }
            }
        }
    }
}
