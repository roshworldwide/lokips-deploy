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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.push.NotificationPermissionEffect
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.BankingDetailsRoute
import com.lokips.android.core.navigation.FileTicketRoute
import com.lokips.android.core.navigation.RequestCallbackRoute
import com.lokips.android.core.navigation.HelpCentreRoute
import com.lokips.android.core.navigation.ManageWorkRoute
import com.lokips.android.core.navigation.AnalyticsProRoute
import com.lokips.android.core.navigation.ServiceDetailRoute
import com.lokips.android.core.navigation.ServicesListRoute
import com.lokips.android.core.navigation.VideosRoute
import com.lokips.android.core.navigation.CampaignAnalyticsRoute
import com.lokips.android.core.navigation.CampaignWizardRoute
import com.lokips.android.core.navigation.ClubAdminRoute
import com.lokips.android.core.navigation.ClubDetailRoute
import com.lokips.android.core.navigation.ClubsRoute
import com.lokips.android.core.navigation.CompaniesRoute
import com.lokips.android.core.navigation.CompanyProfileRoute
import com.lokips.android.core.navigation.CreateCompanyRoute
import com.lokips.android.core.navigation.EditCompanyRoute
import com.lokips.android.core.navigation.CreateClubRoute
import com.lokips.android.core.navigation.ComposeRoute
import com.lokips.android.core.navigation.ConversationRoute
import com.lokips.android.core.navigation.EditProfileRoute
import com.lokips.android.core.navigation.FollowersRoute
import com.lokips.android.core.navigation.HashtagRoute
import com.lokips.android.core.navigation.InnovationRoute
import com.lokips.android.core.navigation.JobApplicationsRoute
import com.lokips.android.core.navigation.JobCreditsRoute
import com.lokips.android.core.navigation.JobDetailRoute
import com.lokips.android.core.navigation.JobsRoute
import com.lokips.android.core.navigation.PostJobRoute
import com.lokips.android.core.navigation.ManageProjectsRoute
import com.lokips.android.core.navigation.MessagesRoute
import com.lokips.android.core.navigation.NewMessageRoute
import com.lokips.android.core.navigation.PayoutsRoute
import com.lokips.android.core.navigation.PostDetailRoute
import com.lokips.android.core.navigation.PremiumRoute
import com.lokips.android.core.navigation.PublishToolRoute
import com.lokips.android.core.navigation.EditToolRoute
import com.lokips.android.core.navigation.CollaborationRoute
import com.lokips.android.core.navigation.ToolDetailRoute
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
import com.lokips.android.ui.feature.clubs.ClubAdminScreen
import com.lokips.android.ui.feature.ads.AdsOfficeScreen
import com.lokips.android.ui.feature.ads.CampaignAnalyticsScreen
import com.lokips.android.ui.feature.ads.CampaignWizardScreen
import com.lokips.android.ui.feature.analytics.RevenueAnalyticsScreen
import com.lokips.android.ui.feature.analytics.AnalyticsProScreen
import com.lokips.android.ui.feature.companies.CompaniesListScreen
import com.lokips.android.ui.feature.innovation.InnovationScreen
import com.lokips.android.ui.feature.saved.SavedScreen
import com.lokips.android.ui.feature.services.ServiceDetailScreen
import com.lokips.android.ui.feature.services.ServicesListScreen
import com.lokips.android.ui.feature.settings.SettingsScreen
import com.lokips.android.ui.feature.support.FileTicketScreen
import com.lokips.android.ui.feature.support.RequestCallbackScreen
import com.lokips.android.ui.feature.support.SupportScreen
import com.lokips.android.ui.feature.support.HelpCentreScreen
import com.lokips.android.ui.feature.videos.VideosScreen
import com.lokips.android.ui.feature.payouts.BankingDetailsScreen
import com.lokips.android.ui.feature.payouts.PayoutsScreen
import com.lokips.android.ui.feature.premium.PremiumScreen
import com.lokips.android.ui.feature.companies.CompanyProfileScreen
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import com.lokips.android.ui.feature.companies.EditCompanyScreen
import com.lokips.android.ui.feature.clubs.ClubDetailScreen
import com.lokips.android.ui.feature.clubs.ClubsListScreen
import com.lokips.android.ui.feature.clubs.CreateClubScreen
import com.lokips.android.ui.feature.jobs.JobApplicationsScreen
import com.lokips.android.ui.feature.jobs.JobCreditsScreen
import com.lokips.android.ui.feature.jobs.JobDetailScreen
import com.lokips.android.ui.feature.jobs.JobsListScreen
import com.lokips.android.ui.feature.jobs.ManageWorkScreen
import com.lokips.android.ui.feature.jobs.PostJobScreen
import com.lokips.android.ui.feature.search.SearchScreen
import com.lokips.android.ui.feature.tools.ManageProjectsScreen
import com.lokips.android.ui.feature.tools.PublishToolScreen
import com.lokips.android.ui.feature.tools.EditToolScreen
import com.lokips.android.ui.feature.tools.CollaborationScreen
import com.lokips.android.ui.feature.tools.ToolDetailScreen
import com.lokips.android.ui.feature.tools.ToolsListScreen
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

    // Ask for POST_NOTIFICATIONS (33+) once we're on a signed-in surface.
    NotificationPermissionEffect()

    val drawerAccounts: DrawerAccountsViewModel = hiltViewModel()

    // Route a notification tap (carried via DeepLinkBus) — mirrors iOS routeFromPush:
    // a DM opens Messages + the conversation; everything else opens Activity.
    val deepLink: DeepLinkViewModel = hiltViewModel()
    val pendingLink by deepLink.bus.pending.collectAsStateWithLifecycle()
    LaunchedEffect(pendingLink) {
        val p = pendingLink ?: return@LaunchedEffect
        when (p.type) {
            "message" -> {
                nav.navigate(MessagesRoute) { launchSingleTop = true }
                p.conversationId?.let { nav.navigate(ConversationRoute(it)) }
            }
            else -> nav.navigate(ActivityRoute) { launchSingleTop = true }
        }
        deepLink.bus.consume()
    }

    ModalNavigationDrawer(
        drawerState = drawer,
        drawerContent = {
            NavDrawer(
                userName = user.name, userHandle = user.username, userAvatar = user.avatar,
                onNavigate = ::fromDrawer,
                onSignOut = { scope.launch { drawer.close() }; onSignOut() },
                onClose = { scope.launch { drawer.close() } },
                otherAccounts = drawerAccounts.otherAccounts(user.id),
                onSwitchAccount = drawerAccounts::switchAccount,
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
                    onOpenCompose = { nav.navigate(ComposeRoute()) },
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
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                )
            }
            composable<ComposeRoute> { e ->
                ComposePostScreen(onClose = { nav.popBackStack() }, clubId = e.toRoute<ComposeRoute>().clubId)
            }

            // ── Profile (Phase 2) ──
            composable<ProfileSelfRoute> { profileDestination(user.username, nav, onBack = null, onOpenDrawer = { openDrawer() }) }
            composable<ProfileRoute> { e -> profileDestination(e.toRoute<ProfileRoute>().username, nav, onBack = { nav.popBackStack() }, onOpenDrawer = null) }
            composable<EditProfileRoute> { EditProfileScreen(onClose = { nav.popBackStack() }) }
            composable<FollowersRoute> { e ->
                val r = e.toRoute<FollowersRoute>()
                FollowersFollowingScreen(
                    username = r.username,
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
                    onOpenMessages = { nav.navigate(MessagesRoute) },
                )
            }
            composable<SearchRoute> {
                SearchScreen(
                    onOpenDrawer = { openDrawer() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                    onOpenJob = { nav.navigate(JobDetailRoute(it)) },
                )
            }

            // ── Tools / Web Network (Phase 3) ──
            composable<ToolsRoute> {
                ToolsListScreen(
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                    onPublish = { nav.navigate(PublishToolRoute) },
                    onOpenDrawer = { openDrawer() },
                    onOpenManage = { nav.navigate(ManageProjectsRoute) },
                )
            }
            composable<ToolDetailRoute> { e ->
                ToolDetailScreen(
                    idOrSlug = e.toRoute<ToolDetailRoute>().idOrSlug,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }
            composable<PublishToolRoute> { PublishToolScreen(onBack = { nav.popBackStack() }) }
            composable<ManageProjectsRoute> {
                ManageProjectsScreen(
                    onBack = { nav.popBackStack() },
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                    onPublish = { nav.navigate(PublishToolRoute) },
                    onEditTool = { nav.navigate(EditToolRoute(it)) },
                    onExplore = { nav.navigate(ToolsRoute) },
                    onOpenCollaboration = { nav.navigate(CollaborationRoute(it)) },
                )
            }
            composable<EditToolRoute> { e ->
                EditToolScreen(
                    toolId = e.toRoute<EditToolRoute>().id,
                    onBack = { nav.popBackStack() },
                    onSaved = { nav.popBackStack() },
                )
            }
            composable<CollaborationRoute> { e ->
                CollaborationScreen(toolId = e.toRoute<CollaborationRoute>().toolId, onBack = { nav.popBackStack() })
            }

            // ── Jobs / Work (Phase 3) ──
            composable<JobsRoute> {
                JobsListScreen(
                    onOpenJob = { nav.navigate(JobDetailRoute(it)) },
                    onPostJob = { nav.navigate(PostJobRoute) },
                    onOpenDrawer = { openDrawer() },
                    onOpenCredits = { nav.navigate(JobCreditsRoute) },
                    onOpenManage = { nav.navigate(ManageWorkRoute) },
                )
            }
            composable<ManageWorkRoute> {
                ManageWorkScreen(
                    onBack = { nav.popBackStack() },
                    onOpenApplications = { nav.navigate(JobApplicationsRoute(it)) },
                )
            }
            composable<JobDetailRoute> { e ->
                JobDetailScreen(
                    jobId = e.toRoute<JobDetailRoute>().jobId,
                    onBack = { nav.popBackStack() },
                    onOpenApplications = { nav.navigate(JobApplicationsRoute(it)) },
                    onOpenCredits = { nav.navigate(JobCreditsRoute) },
                )
            }
            composable<PostJobRoute> { PostJobScreen(onBack = { nav.popBackStack() }, onOpenCredits = { nav.navigate(JobCreditsRoute) }) }
            composable<JobApplicationsRoute> { e ->
                JobApplicationsScreen(
                    jobId = e.toRoute<JobApplicationsRoute>().jobId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }
            composable<JobCreditsRoute> { JobCreditsScreen(onBack = { nav.popBackStack() }) }

            // ── Clubs (Phase 3) ──
            composable<ClubsRoute> {
                ClubsListScreen(
                    onOpenClub = { nav.navigate(ClubDetailRoute(it)) },
                    onCreateClub = { nav.navigate(CreateClubRoute) },
                    onManageClub = { nav.navigate(ClubAdminRoute(it)) },
                    onOpenDrawer = { openDrawer() },
                )
            }
            composable<ClubDetailRoute> { e ->
                ClubDetailScreen(
                    idOrSlug = e.toRoute<ClubDetailRoute>().idOrSlug,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenAdmin = { nav.navigate(ClubAdminRoute(it)) },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onComposeInClub = { clubId -> nav.navigate(ComposeRoute(clubId)) },
                )
            }
            composable<CreateClubRoute> {
                CreateClubScreen(
                    onBack = { nav.popBackStack() },
                    onCreated = { club ->
                        nav.popBackStack()
                        nav.navigate(ClubDetailRoute(club.id))
                    },
                )
            }
            composable<ClubAdminRoute> { e ->
                ClubAdminScreen(
                    clubId = e.toRoute<ClubAdminRoute>().clubId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                )
            }

            // ── Misc (Phase 4) ──
            composable<InnovationRoute> {
                InnovationScreen(onBack = { nav.popBackStack() }, onOpenProfile = { nav.navigate(ProfileRoute(it)) }, onOpenConversation = { nav.navigate(ConversationRoute(it)) })
            }
            composable<VideosRoute> {
                VideosScreen(
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenPostComments = { nav.navigate(PostDetailRoute(it)) },
                )
            }
            composable<ServicesListRoute> {
                ServicesListScreen(onBack = { nav.popBackStack() }, onOpenService = { nav.navigate(ServiceDetailRoute(it)) })
            }
            composable<ServiceDetailRoute> { e ->
                ServiceDetailScreen(serviceId = e.toRoute<ServiceDetailRoute>().serviceId, onBack = { nav.popBackStack() })
            }
            // ── Companies (Phase 3) ──
            composable<CompaniesRoute> {
                CompaniesListScreen(
                    onOpenCompany = { nav.navigate(CompanyProfileRoute(it)) },
                    onCreateCompany = { nav.navigate(CreateCompanyRoute) },
                    onOpenDrawer = { openDrawer() },
                )
            }
            composable<CompanyProfileRoute> { e ->
                CompanyProfileScreen(
                    companyId = e.toRoute<CompanyProfileRoute>().companyId,
                    onBack = { nav.popBackStack() },
                    onEdit = { nav.navigate(EditCompanyRoute(it)) },
                )
            }
            composable<CreateCompanyRoute> {
                CreateCompanyScreen(
                    onBack = { nav.popBackStack() },
                    onCreated = { company ->
                        nav.popBackStack()
                        nav.navigate(CompanyProfileRoute(company.id))
                    },
                )
            }
            composable<EditCompanyRoute> { e ->
                EditCompanyScreen(companyId = e.toRoute<EditCompanyRoute>().companyId, onBack = { nav.popBackStack() })
            }

            // ── Money (Phase 4) ──
            composable<PremiumRoute> { PremiumScreen(onBack = { nav.popBackStack() }, onCreateCompany = { nav.navigate(CreateCompanyRoute) }) }
            composable<AdsRoute> {
                AdsOfficeScreen(
                    onBack = { nav.popBackStack() },
                    onCreateCampaign = { nav.navigate(CampaignWizardRoute) },
                    onOpenCampaignAnalytics = { nav.navigate(CampaignAnalyticsRoute(it)) },
                )
            }
            composable<CampaignWizardRoute> { CampaignWizardScreen(onBack = { nav.popBackStack() }) }
            composable<CampaignAnalyticsRoute> { e ->
                CampaignAnalyticsScreen(campaignId = e.toRoute<CampaignAnalyticsRoute>().campaignId, onBack = { nav.popBackStack() })
            }
            composable<RevenueAnalyticsRoute> {
                RevenueAnalyticsScreen(
                    onBack = { nav.popBackStack() },
                    onOpenPayouts = { nav.navigate(PayoutsRoute) },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                )
            }
            composable<AnalyticsProRoute> {
                AnalyticsProScreen(
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onNewPost = { nav.navigate(ComposeRoute()) },
                    onPublishTool = { nav.navigate(PublishToolRoute) },
                    onCreateClub = { nav.navigate(CreateClubRoute) },
                    onEditProfile = { nav.navigate(EditProfileRoute) },
                    onRaiseFunds = { nav.navigate(PremiumRoute) },
                    onMessages = { nav.navigate(MessagesRoute) },
                    onPostJob = { nav.navigate(PostJobRoute) },
                    onCreateAd = { nav.navigate(CampaignWizardRoute) },
                )
            }
            composable<PayoutsRoute> {
                PayoutsScreen(onBack = { nav.popBackStack() }, onOpenBanking = { nav.navigate(BankingDetailsRoute) })
            }
            composable<BankingDetailsRoute> { BankingDetailsScreen(onBack = { nav.popBackStack() }) }
            composable<SavedRoute> {
                SavedScreen(
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) },
                    onOpenHashtag = { nav.navigate(HashtagRoute(it)) },
                )
            }
            composable<SettingsRoute> {
                SettingsScreen(
                    onBack = { nav.popBackStack() },
                    onSignOut = onSignOut,
                    onOpenHelpCentre = { nav.navigate(HelpCentreRoute) },
                    onOpenContactSupport = { nav.navigate(SupportRoute) },
                )
            }
            composable<SupportRoute> {
                SupportScreen(
                    onBack = { nav.popBackStack() },
                    onFileTicket = { nav.navigate(FileTicketRoute) },
                    onRequestCallback = { nav.navigate(RequestCallbackRoute) },
                )
            }
            composable<FileTicketRoute> { FileTicketScreen(onBack = { nav.popBackStack() }) }
            composable<RequestCallbackRoute> { RequestCallbackScreen(onBack = { nav.popBackStack() }) }
            composable<HelpCentreRoute> {
                HelpCentreScreen(
                    onBack = { nav.popBackStack() },
                    onContactSupport = { nav.navigate(SupportRoute) },
                    onReportBug = { nav.navigate(FileTicketRoute) },
                )
            }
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
