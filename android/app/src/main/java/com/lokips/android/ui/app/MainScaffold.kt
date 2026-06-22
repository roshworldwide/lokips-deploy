package com.lokips.android.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.ClubsRoute
import com.lokips.android.core.navigation.CompaniesRoute
import com.lokips.android.core.navigation.ComposeRoute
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
import com.lokips.android.data.model.User
import com.lokips.android.ui.feature.feed.ComposePostScreen
import com.lokips.android.ui.feature.feed.FeedScreen
import com.lokips.android.ui.feature.feed.HashtagFeedScreen
import com.lokips.android.ui.feature.feed.PostDetailScreen
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.launch

/**
 * Signed-in app shell — port of iOS `MainTabView`: a left ModalNavigationDrawer +
 * one NavHost, and crucially NO bottom tab bar. Each screen owns its own top bar
 * (the feed's hamburger/logo/bell). Phase 1 wires Feed + PostDetail + Hashtag +
 * Compose; the rest are stubs reached from the drawer (Phases 2–4).
 */
@Composable
fun MainScaffold(user: User, unreadNotifications: Int, onSignOut: () -> Unit) {
    val nav = rememberNavController()
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()

    fun openDrawer() = scope.launch { drawer.open() }
    fun fromDrawer(route: Any) {
        scope.launch { drawer.close() }
        nav.navigate(route) { launchSingleTop = true }
    }

    ModalNavigationDrawer(
        drawerState = drawer,
        drawerContent = {
            NavDrawer(
                userName = user.name,
                userHandle = user.username,
                userAvatar = user.avatar,
                onNavigate = ::fromDrawer,
                onSignOut = { scope.launch { drawer.close() }; onSignOut() },
            )
        },
    ) {
        NavHost(
            navController = nav,
            startDestination = SocialRoute,
            modifier = Modifier.fillMaxSize().background(LokipsTheme.colors.background),
        ) {
            composable<SocialRoute> {
                FeedScreen(
                    onOpenDrawer = { openDrawer() },
                    unreadNotifications = unreadNotifications,
                    onOpenNotifications = { nav.navigate(ActivityRoute) { launchSingleTop = true } },
                    onOpenSearch = { nav.navigate(SearchRoute) { launchSingleTop = true } },
                    onOpenCompose = { nav.navigate(ComposeRoute) },
                    onOpenWebNetwork = { nav.navigate(ToolsRoute) },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }
            composable<PostDetailRoute> { entry ->
                PostDetailScreen(
                    postId = entry.toRoute<PostDetailRoute>().postId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }
            composable<HashtagRoute> { entry ->
                HashtagFeedScreen(
                    tag = entry.toRoute<HashtagRoute>().tag,
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }
            composable<ComposeRoute> { ComposePostScreen(onClose = { nav.popBackStack() }) }

            // Pushed (back) — feature screens land in later phases.
            composable<ProfileRoute> { PushedStub("Profile", "Phase 2") { nav.popBackStack() } }

            // Sections + "more" destinations reached from the drawer (hamburger).
            composable<SearchRoute> { SectionStub("Search", "Phase 2", ::openDrawer) }
            composable<MessagesRoute> { SectionStub("Messages", "Phase 2", ::openDrawer) }
            composable<ActivityRoute> { SectionStub("Notifications", "Phase 2", ::openDrawer) }
            composable<ProfileSelfRoute> { SectionStub("Profile", "Phase 2", ::openDrawer) }
            composable<ClubsRoute> { SectionStub("Clubs", "Phase 3", ::openDrawer) }
            composable<JobsRoute> { SectionStub("Work", "Phase 3", ::openDrawer) }
            composable<ToolsRoute> { SectionStub("Services", "Phase 3", ::openDrawer) }
            composable<InnovationRoute> { SectionStub("Innovation", "Phase 4", ::openDrawer) }
            composable<ManageProjectsRoute> { SectionStub("Manage projects", "Phase 3", ::openDrawer) }
            composable<CompaniesRoute> { SectionStub("My companies", "Phase 3", ::openDrawer) }
            composable<AdsRoute> { SectionStub("Ads Office", "Phase 4", ::openDrawer) }
            composable<RevenueAnalyticsRoute> { SectionStub("Revenue & Analytics", "Phase 4", ::openDrawer) }
            composable<PayoutsRoute> { SectionStub("Payouts", "Phase 4", ::openDrawer) }
            composable<PremiumRoute> { SectionStub("Premium", "Phase 4", ::openDrawer) }
            composable<SavedRoute> { SectionStub("Saved", "Phase 4", ::openDrawer) }
            composable<SettingsRoute> { SectionStub("Settings", "Phase 4", ::openDrawer) }
            composable<SupportRoute> { SectionStub("Help & Support", "Phase 4", ::openDrawer) }
        }
    }
}
