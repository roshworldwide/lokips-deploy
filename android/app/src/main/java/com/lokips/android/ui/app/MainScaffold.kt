package com.lokips.android.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.ClubsRoute
import com.lokips.android.core.navigation.CompaniesRoute
import com.lokips.android.core.navigation.ComposeRoute
import com.lokips.android.core.navigation.ConversationRoute
import com.lokips.android.core.navigation.EditProfileRoute
import com.lokips.android.core.navigation.FollowersRoute
import com.lokips.android.core.navigation.HashtagRoute
import com.lokips.android.core.navigation.InnovationRoute
import com.lokips.android.core.navigation.JobsRoute
import com.lokips.android.core.navigation.ManageProjectsRoute
import com.lokips.android.core.navigation.MessagesRoute
import com.lokips.android.core.navigation.NewMessageRoute
import com.lokips.android.core.navigation.PayoutsRoute
import com.lokips.android.core.navigation.PostDetailRoute
import com.lokips.android.core.navigation.PremiumRoute
import com.lokips.android.core.navigation.ProfileRoute
import com.lokips.android.core.navigation.ProfileSelfRoute
import com.lokips.android.core.navigation.ProfileViewsRoute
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
import com.lokips.android.ui.feature.messages.ConversationScreen
import com.lokips.android.ui.feature.messages.InboxScreen
import com.lokips.android.ui.feature.messages.NewMessageScreen
import com.lokips.android.ui.feature.notifications.NotificationsScreen
import com.lokips.android.ui.feature.profile.EditProfileScreen
import com.lokips.android.ui.feature.profile.FollowTab
import com.lokips.android.ui.feature.profile.FollowersFollowingScreen
import com.lokips.android.ui.feature.profile.ProfileScreen
import com.lokips.android.ui.feature.profile.ProfileViewsScreen
import com.lokips.android.ui.feature.search.SearchScreen
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.launch

/**
 * Signed-in app shell — port of iOS `MainTabView`: left ModalNavigationDrawer +
 * one NavHost, no bottom tab bar. Phase 1 (feed) + Phase 2 (people & comms) are
 * live; the rest are drawer-reached stubs (Phases 3–4).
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
                userName = user.name, userHandle = user.username, userAvatar = user.avatar,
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
            // ── Feed (Phase 1) ──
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
            composable<PostDetailRoute> { e ->
                PostDetailScreen(
                    postId = e.toRoute<PostDetailRoute>().postId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }
            composable<HashtagRoute> { e ->
                HashtagFeedScreen(
                    tag = e.toRoute<HashtagRoute>().tag,
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }
            composable<ComposeRoute> { ComposePostScreen(onClose = { nav.popBackStack() }) }

            // ── Profile (Phase 2) ──
            composable<ProfileSelfRoute> { profileDestination(user.username, nav, onBack = null, onOpenDrawer = { openDrawer() }) }
            composable<ProfileRoute> { e -> profileDestination(e.toRoute<ProfileRoute>().username, nav, onBack = { nav.popBackStack() }, onOpenDrawer = null) }
            composable<EditProfileRoute> { EditProfileScreen(onClose = { nav.popBackStack() }) }
            composable<FollowersRoute> { e ->
                val r = e.toRoute<FollowersRoute>()
                FollowersFollowingScreen(
                    userId = r.userId,
                    initialTab = if (r.followers) FollowTab.FOLLOWERS else FollowTab.FOLLOWING,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }
            composable<ProfileViewsRoute> { e ->
                ProfileViewsScreen(
                    userId = e.toRoute<ProfileViewsRoute>().userId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }

            // ── Messages / Notifications / Search (Phase 2) ──
            composable<MessagesRoute> {
                InboxScreen(
                    onOpenConversation = { nav.navigate(ConversationRoute(it)) },
                    onNewMessage = { nav.navigate(NewMessageRoute) },
                    onOpenDrawer = { openDrawer() },
                )
            }
            composable<ConversationRoute> { e ->
                ConversationScreen(
                    conversationId = e.toRoute<ConversationRoute>().conversationId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }
            composable<NewMessageRoute> {
                NewMessageScreen(
                    onBack = { nav.popBackStack() },
                    onOpenConversation = { id ->
                        nav.popBackStack()
                        nav.navigate(ConversationRoute(id))
                    },
                )
            }
            composable<ActivityRoute> {
                NotificationsScreen(
                    onOpenDrawer = { openDrawer() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }
            composable<SearchRoute> {
                SearchScreen(
                    onOpenDrawer = { openDrawer() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }

            // ── Drawer "more" destinations — Phases 3–4 stubs ──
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

@Composable
private fun profileDestination(
    username: String,
    nav: NavHostController,
    onBack: (() -> Unit)?,
    onOpenDrawer: (() -> Unit)?,
) {
    ProfileScreen(
        username = username,
        onOpenPost = { nav.navigate(PostDetailRoute(it)) },
        onOpenProfile = { nav.navigate(ProfileRoute(it)) },
        onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
        onOpenFollowers = { nav.navigate(FollowersRoute(it, followers = true)) },
        onOpenFollowing = { nav.navigate(FollowersRoute(it, followers = false)) },
        onOpenProfileViews = { nav.navigate(ProfileViewsRoute(it)) },
        onOpenEdit = { nav.navigate(EditProfileRoute) },
        onOpenConversation = { nav.navigate(ConversationRoute(it)) },
        onOpenDrawer = onOpenDrawer,
        onBack = onBack,
    )
}
