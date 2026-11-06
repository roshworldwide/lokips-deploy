package com.lokips.android.ui.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.toRoute
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.BuildConfig
import com.lokips.android.core.push.NotificationPermissionEffect
import com.lokips.android.core.navigation.DropsRoute
import com.lokips.android.core.navigation.ActivityRoute
import com.lokips.android.core.navigation.AdsRoute
import com.lokips.android.core.navigation.BankingDetailsRoute
import com.lokips.android.core.navigation.HelpCentreRoute
import com.lokips.android.core.navigation.AnalyticsProRoute
import com.lokips.android.core.navigation.ServiceDetailRoute
import com.lokips.android.core.navigation.ServicesListRoute
import com.lokips.android.core.navigation.VideosRoute
import com.lokips.android.core.navigation.CampaignAnalyticsRoute
import com.lokips.android.core.navigation.CampaignWizardRoute
import com.lokips.android.core.navigation.CompaniesRoute
import com.lokips.android.core.navigation.CompanyProfileRoute
import com.lokips.android.core.navigation.CreateCompanyRoute
import com.lokips.android.core.navigation.EditCompanyRoute
import com.lokips.android.core.navigation.ComposeRoute
import com.lokips.android.core.navigation.ConversationRoute
import com.lokips.android.core.navigation.EditProfileRoute
import com.lokips.android.core.navigation.FollowersRoute
import com.lokips.android.core.navigation.HashtagRoute
import com.lokips.android.core.navigation.InnovationRoute
import com.lokips.android.core.navigation.LokipsDeepLink
import com.lokips.android.core.navigation.ManageProjectsRoute
import com.lokips.android.core.navigation.MessagesRoute
import com.lokips.android.core.navigation.NewMessageRoute
import com.lokips.android.core.navigation.PayoutsRoute
import com.lokips.android.core.navigation.PostDetailRoute
import com.lokips.android.core.navigation.PremiumRoute
import com.lokips.android.core.navigation.PublishToolRoute
import com.lokips.android.core.navigation.ReferDiwaliRoute
import com.lokips.android.core.navigation.ReferFestRoute
import com.lokips.android.core.navigation.ReferJoiningRoute
import com.lokips.android.core.navigation.ReferRoute
import com.lokips.android.core.navigation.EditToolRoute
import com.lokips.android.core.navigation.CollaborationRoute
import com.lokips.android.core.navigation.ToolDetailRoute
import com.lokips.android.core.navigation.ProfileRoute
import com.lokips.android.core.navigation.ProfileSelfRoute
import com.lokips.android.core.navigation.ProfileViewsRoute
import com.lokips.android.core.navigation.RevenueAnalyticsRoute
import com.lokips.android.core.navigation.SavedRoute
import com.lokips.android.core.navigation.ScheduledPostsRoute
import com.lokips.android.core.navigation.SearchRoute
import com.lokips.android.core.navigation.SendPostRoute
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.core.navigation.SettingsRoute
import com.lokips.android.core.navigation.SettingsV2Route
import com.lokips.android.core.navigation.SocialRoute
import com.lokips.android.core.navigation.ToolsRoute
import com.lokips.android.data.model.User
import com.lokips.android.ui.components.DrawerUser
import com.lokips.android.ui.components.LocalDrawerUser
import com.lokips.android.ui.feature.drops.DropReshareComposer
import com.lokips.android.ui.feature.drops.DropsOpenHost
import com.lokips.android.ui.feature.drops.DropsOpenRequest
import com.lokips.android.ui.feature.drops.DropsScreen
import com.lokips.android.ui.feature.drops.DropsViewModel
import com.lokips.android.ui.feature.drops.UploadBanner
import com.lokips.android.ui.feature.feed.ComposePostScreen
import com.lokips.android.ui.feature.feed.FeedScreen
import com.lokips.android.ui.feature.feed.HashtagFeedScreen
import com.lokips.android.ui.feature.feed.PostDetailScreen
import com.lokips.android.ui.feature.feed.SocialBottomBar
import com.lokips.android.ui.feature.feed.SocialTab
import com.lokips.android.ui.feature.feed.ScheduledPostsScreen
import com.lokips.android.ui.feature.auth.LoginScreen
import com.lokips.android.ui.feature.auth.SignupDraft
import com.lokips.android.ui.feature.auth.SignupScreen
import com.lokips.android.ui.feature.messages.ConversationScreen
import com.lokips.android.ui.feature.messages.InboxScreen
import com.lokips.android.ui.feature.messages.NewMessageScreen
import com.lokips.android.ui.feature.messages.SendPostScreen
import com.lokips.android.ui.feature.notifications.NotificationsScreen
import com.lokips.android.ui.feature.profile.EditProfileScreen
import com.lokips.android.ui.feature.profile.FollowTab
import com.lokips.android.ui.feature.profile.FollowersFollowingScreen
import com.lokips.android.ui.feature.profile.ProfileScreen
import com.lokips.android.ui.feature.profile.ProfileViewsScreen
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
import com.lokips.android.ui.feature.settings.SettingsV2Screen
import com.lokips.android.ui.feature.refer.ReferDiwaliScreen
import com.lokips.android.ui.feature.refer.ReferFestScreen
import com.lokips.android.ui.feature.refer.ReferHubScreen
import com.lokips.android.ui.feature.refer.ReferJoiningScreen
import com.lokips.android.ui.feature.refer.ReferViewModel
import com.lokips.android.ui.feature.settings.settingsDestination
import com.lokips.android.ui.feature.support.HelpCentreScreen
import com.lokips.android.data.model.SupportTicketType
import com.lokips.android.ui.feature.videos.VideosScreen
import com.lokips.android.ui.feature.payouts.BankingDetailsScreen
import com.lokips.android.ui.feature.payouts.PayoutsScreen
import com.lokips.android.ui.feature.premium.PremiumScreen
import com.lokips.android.ui.feature.companies.CompanyProfileScreen
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import com.lokips.android.ui.feature.companies.EditCompanyScreen
import com.lokips.android.ui.feature.search.SearchScreen
import com.lokips.android.ui.feature.tools.ManageProjectsScreen
import com.lokips.android.ui.feature.tools.PublishToolScreen
import com.lokips.android.ui.feature.tools.EditToolScreen
import com.lokips.android.ui.feature.tools.CollaborationScreen
import com.lokips.android.ui.feature.tools.ToolDetailScreen
import com.lokips.android.ui.feature.tools.ToolsListScreen
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.flow.MutableSharedFlow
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

    // Drops (experimental): one store per account, Activity-scoped like the other
    // per-account VMs, so an upload keeps going after the tab is left. Null when
    // the build has it off, which also hides the bar's middle item.
    val drops = if (BuildConfig.DROPS_ENABLED) hiltViewModel<DropsViewModel>(key = "drops-${user.id}").store(user.id) else null

    // The Inbox (and Drops) keep the Social lower nav bar. Taps hop between
    // the sections without stacking them: each pops back to Social first.
    // Search tapped while Search is current: the screen clears results, scrolls
    // to the top or focuses its field (handoff 27 Oct 2026, item 12, A3).
    val searchReselect = remember { MutableSharedFlow<Unit>(extraBufferCapacity = 1) }

    // Item 3: a profile's drop ring (A3) or a `drop_mention` card (A2.3) opens
    // the viewer from outside the Drops tab. Hosted here, with the upload
    // banner, because the store lives here and the viewer must cover whatever
    // screen asked for it.
    var dropsOpen by remember { mutableStateOf<DropsOpenRequest?>(null) }
    // Item 3, A2.4: the drop being added to one of yours ("Add to your drop").
    var dropsReshare by remember { mutableStateOf<String?>(null) }

    @OptIn(ExperimentalLayoutApi::class)
    @Composable
    fun WithSocialBar(selected: SocialTab, content: @Composable () -> Unit) {
        fun hop(route: Any) = nav.navigate(route) { popUpTo<SocialRoute>(); launchSingleTop = true }
        // On Search the bar hides while the keyboard is up, so it never floats on it.
        val hideForIme = selected == SocialTab.Search && WindowInsets.isImeVisible
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(1f)) { content() }
            if (!hideForIme) SocialBottomBar(
                selected = selected,
                onHome = { nav.popBackStack<SocialRoute>(inclusive = false) },
                onVideos = { hop(VideosRoute()) },
                onMessages = { hop(MessagesRoute) },
                onSearch = { if (selected == SocialTab.Search) searchReselect.tryEmit(Unit) else hop(SearchRoute()) },
                onDrops = drops?.let { { hop(DropsRoute) } },
            )
        }
    }

    // Ask for POST_NOTIFICATIONS (33+) once we're on a signed-in surface.
    NotificationPermissionEffect()

    val drawerAccounts: DrawerAccountsViewModel = hiltViewModel()
    // "login" | "signup" while the add-account sheet is open, else null.
    var addAccountMode by remember { mutableStateOf<String?>(null) }
    // A successful sign-in swaps the active user — close the sheet. Coming
    // back from an add-account signup's code screen ("back") reopens it, and
    // SignupScreen restores the draft one step back (SignupDraft).
    LaunchedEffect(user.id) { addAccountMode = if (SignupDraft.resumeStep != null) "signup" else null }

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

    // Route a tapped lokips.com App Link (shared post / tool / profile URL).
    // Handled here rather than in MainActivity because the NavHost below only
    // exists inside this composition — navigating from onCreate would race it.
    val pendingWebLink by deepLink.bus.pendingWebLink.collectAsStateWithLifecycle()
    LaunchedEffect(pendingWebLink) {
        when (val link = pendingWebLink) {
            null -> return@LaunchedEffect
            is LokipsDeepLink.Post -> nav.navigate(PostDetailRoute(link.postId))
            is LokipsDeepLink.Tool -> nav.navigate(ToolDetailRoute(link.idOrSlug))
            // launchSingleTop: re-tapping the same profile link shouldn't stack
            // duplicate copies of the screen on the back stack.
            is LokipsDeepLink.Profile ->
                nav.navigate(ProfileRoute(link.username)) { launchSingleTop = true }
            // A14: this scaffold only exists when someone is signed in, and a
            // signed-in tap counts for nothing — only a new account is a
            // referral. So keep the code (it is harmless, and a second account
            // on this phone will not be counted either) and show whoever sent
            // it, which is the one useful thing left to do.
            is LokipsDeepLink.Invite -> {
                deepLink.inviteStore.code = link.code
                val handle = runCatching { deepLink.referRepository.inviter(link.code)?.handle }.getOrNull()
                if (!handle.isNullOrBlank()) {
                    nav.navigate(ProfileRoute(handle)) { launchSingleTop = true }
                }
            }
        }
        deepLink.bus.consumeWebLink()
    }

    ModalNavigationDrawer(
        drawerState = drawer,
        drawerContent = {
            NavDrawer(
                userName = user.name, userHandle = user.username, userAvatar = user.avatar,
                userIsVerified = user.isVerified, userTier = user.subscriptionTier,
                onNavigate = ::fromDrawer,
                onSignOut = { scope.launch { drawer.close() }; onSignOut() },
                onClose = { scope.launch { drawer.close() } },
                otherAccounts = drawerAccounts.otherAccounts(user.id),
                onSwitchAccount = drawerAccounts::switchAccount,
                // Previously unwired, so both rows just toasted "Log out to …".
                // Signing in/up while already signed in adds the account to
                // MultiAccountStore and makes it active — no sign-out needed.
                onAddAccount = { addAccountMode = "login" },
                onCreateAccount = { addAccountMode = "signup" },
            )
        },
    ) {
        Box(Modifier.fillMaxSize()) {
        // Expose the signed-in user so every screen's top bar can render their
        // avatar as the drawer button (replaces the hamburger). Updates live when
        // the user changes their photo/name.
        CompositionLocalProvider(LocalDrawerUser provides DrawerUser(user.name, user.avatar)) {
        NavHost(
            navController = nav,
            startDestination = SocialRoute,
            // statusBarsPadding/navigationBarsPadding keep every screen's top bar
            // (avatar, logo, bell) and bottom content (buttons, dialogs) clear of
            // the system status/gesture bars now that MainActivity draws
            // edge-to-edge. One choke point so no individual screen has to
            // remember to pad itself.
            modifier = Modifier.fillMaxSize().background(LokipsTheme.colors.background)
                .statusBarsPadding().navigationBarsPadding(),
        ) {
            // ── Feed (Phase 1) ──
            composable<SocialRoute> {
                FeedScreen(
                    onOpenDrawer = { openDrawer() },
                    unreadNotifications = unreadNotifications,
                    onOpenNotifications = { nav.navigate(ActivityRoute) { launchSingleTop = true } },
                    onOpenSearch = { nav.navigate(SearchRoute()) { launchSingleTop = true } },
                    onOpenCompose = { nav.navigate(ComposeRoute()) },
                    onOpenWebNetwork = { nav.navigate(ToolsRoute) },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenHashtag = { nav.navigate(SearchRoute("#${it.removePrefix("#")}")) },
                    // Tapping a feed video opens the reels player positioned on it.
                    onOpenVideo = { nav.navigate(VideosRoute(startPostId = it)) },
                    // Bottom bar (Home opens the drawer via onOpenDrawer).
                    onOpenVideos = { nav.navigate(VideosRoute()) { launchSingleTop = true } },
                    onOpenMessages = { nav.navigate(MessagesRoute) { launchSingleTop = true } },
                    onOpenDrops = drops?.let { { nav.navigate(DropsRoute) { launchSingleTop = true } } },
                )
            }
            composable<PostDetailRoute> { e ->
                val route = e.toRoute<PostDetailRoute>()
                PostDetailScreen(
                    postId = route.postId,
                    focusReplyId = route.focusReplyId,
                    // Tap a reply → its own thread; empty id = back to all replies.
                    onOpenReplyThread = { replyId ->
                        nav.navigate(PostDetailRoute(route.postId, replyId.ifEmpty { null }))
                    },
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenHashtag = { nav.navigate(SearchRoute("#${it.removePrefix("#")}")) },
                    onOpenVideo = { nav.navigate(VideosRoute(startPostId = it)) },
                    // A tapped thread continuation opens as its own post page.
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                )
            }
            composable<SendPostRoute> { e ->
                val route = e.toRoute<SendPostRoute>()
                val ctx = LocalContext.current
                SendPostScreen(
                    postId = route.postId,
                    mediaUrl = route.mediaUrl,
                    videoUrl = route.videoUrl,
                    isVideo = route.isVideo,
                    authorHandle = route.authorHandle,
                    authorAvatarUrl = route.authorAvatarUrl,
                    shareUrl = ShareLinks.post(route.postId),
                    onBack = { nav.popBackStack() },
                    onCopyLink = { url ->
                        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("Lokips post", url))
                    },
                    // Leaves Lokips entirely, so it skips the recipient list and
                    // its privacy rules — the spec is explicit that it does.
                    onShareExternally = { url ->
                        ctx.startActivity(
                            Intent.createChooser(
                                Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, url)
                                    setPackage("com.whatsapp")
                                },
                                "Share",
                            ),
                        )
                    },
                )
            }
            composable<HashtagRoute> { e ->
                HashtagFeedScreen(
                    tag = e.toRoute<HashtagRoute>().tag,
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenHashtag = { nav.navigate(SearchRoute("#${it.removePrefix("#")}")) },
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                )
            }
            composable<ComposeRoute> { e ->
                ComposePostScreen(onClose = { nav.popBackStack() }, clubId = e.toRoute<ComposeRoute>().clubId)
            }

            // ── Profile (Phase 2) ──
            // Own profile is always pushed (from the drawer), so it has a real
            // back-stack entry — give it a back arrow as well as the drawer avatar.
            // Item 3, A3: null when the build has Drops off, which also hides the ring.
            val openUserDrops: ((String) -> Unit)? =
                if (drops != null) { { userId -> dropsOpen = DropsOpenRequest.Person(userId) } } else null
            composable<ProfileSelfRoute> {
                profileDestination(user.username, nav, onBack = { nav.popBackStack() }, onOpenDrawer = { openDrawer() }, onOpenUserDrops = openUserDrops)
            }
            composable<ProfileRoute> { e ->
                profileDestination(e.toRoute<ProfileRoute>().username, nav, onBack = { nav.popBackStack() }, onOpenDrawer = null, onOpenUserDrops = openUserDrops)
            }
            composable<EditProfileRoute> { EditProfileScreen(onClose = { nav.popBackStack() }) }
            composable<FollowersRoute> { e ->
                val r = e.toRoute<FollowersRoute>()
                FollowersFollowingScreen(
                    username = r.username,
                    initialTab = if (r.followers) FollowTab.FOLLOWERS else FollowTab.FOLLOWING,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                )
            }
            composable<ProfileViewsRoute> { e ->
                ProfileViewsScreen(
                    userId = e.toRoute<ProfileViewsRoute>().userId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                )
            }

            // ── Messages / Notifications / Search (Phase 2) ──
            composable<MessagesRoute> {
                WithSocialBar(SocialTab.Messages) {
                    InboxScreen(
                        onOpenConversation = { nav.navigate(ConversationRoute(it)) },
                        onNewMessage = { nav.navigate(NewMessageRoute) },
                        onOpenDrawer = { openDrawer() },
                        onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    )
                }
            }
            composable<ConversationRoute> { e ->
                ConversationScreen(
                    conversationId = e.toRoute<ConversationRoute>().conversationId,
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    // A shared card: a clip plays in Clips from that clip (same
                    // route as a Search clip tile), any other post opens its page.
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenClip = { nav.navigate(VideosRoute(startPostId = it)) },
                    // Item 3, A2.3 / A2.4: the viewer opens over the chat and
                    // closes back to it; reshare opens the Drops composer.
                    onOpenDrop = { dropId -> dropsOpen = DropsOpenRequest.Drop(dropId) },
                    onAddToYourDrop = { dropId -> dropsReshare = dropId },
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
                val settingsContext = LocalContext.current
                NotificationsScreen(
                    onOpenDrawer = { openDrawer() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenMessages = { nav.navigate(MessagesRoute) },
                    // A drop mention opens Drops (when this build has it), where the author's ring is.
                    onOpenDrops = {
                        if (drops != null) {
                            com.lokips.android.ui.feature.drops.DropsEntry.markNext("notification")
                            nav.navigate(DropsRoute) { launchSingleTop = true }
                        }
                    },
                    onOpenSettings = { nav.navigate(settingsDestination(settingsContext, page = "notifications")) },
                )
            }
            composable<SearchRoute> { e ->
                // The bar stays on Search and its results, however Search was opened.
                WithSocialBar(SocialTab.Search) {
                    SearchScreen(
                        initialQuery = e.toRoute<SearchRoute>().initialQuery,
                        onOpenDrawer = { openDrawer() },
                        onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                        onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                        // A hashtag opens the SAME results a typed search does.
                        onOpenHashtag = { nav.navigate(SearchRoute("#${it.removePrefix("#")}")) },
                        onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                        // A clip tile opens the Clips player on that clip.
                        onOpenClip = { nav.navigate(VideosRoute(startPostId = it)) },
                        reselect = searchReselect,
                    )
                }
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
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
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

            // ── Drops (experimental) ──
            if (drops != null) {
                composable<DropsRoute> {
                    WithSocialBar(SocialTab.Drops) {
                        DropsScreen(
                            store = drops,
                            onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                        )
                    }
                }
            }

            // ── Misc (Phase 4) ──
            composable<InnovationRoute> {
                InnovationScreen(onBack = { nav.popBackStack() }, onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } }, onOpenConversation = { nav.navigate(ConversationRoute(it)) })
            }
            composable<VideosRoute> {
                VideosScreen(
                    onBack = { nav.popBackStack() },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenPostComments = { nav.navigate(PostDetailRoute(it)) },
                    // Share spec §1 — the in-app Send video screen. `postId` is
                    // nullable on a reel, so fall back to the reel id, which is
                    // what ShareLinks already uses for the external link.
                    onSendVideo = { reel ->
                        nav.navigate(
                            SendPostRoute(
                                postId = reel.postId ?: reel.id,
                                mediaUrl = reel.thumbnail ?: reel.video,
                                videoUrl = reel.video,
                                isVideo = true,
                                authorHandle = reel.authorHandle,
                                authorAvatarUrl = reel.authorAvatar,
                            ),
                        )
                    },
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
            // Revenue Analytics is open to EVERY signed-in user. Only the
            // Dashboard (AnalyticsPro) is a subscriber feature — gating both
            // made this screen answer "Dashboard is a subscriber feature"
            // (client 2026-08-10).
            composable<RevenueAnalyticsRoute> {
                RevenueAnalyticsScreen(
                    onBack = { nav.popBackStack() },
                    onOpenPayouts = { nav.navigate(PayoutsRoute) },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                )
            }
            composable<AnalyticsProRoute> {
                SubscriberGate(nav = nav) {
                AnalyticsProScreen(
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onNewPost = { nav.navigate(ComposeRoute()) },
                    onPublishTool = { nav.navigate(PublishToolRoute) },
                    onEditProfile = { nav.navigate(EditProfileRoute) },
                    onRaiseFunds = { nav.navigate(PremiumRoute) },
                    onMessages = { nav.navigate(MessagesRoute) },
                    onCreateAd = { nav.navigate(CampaignWizardRoute) },
                )
                }
            }
            composable<PayoutsRoute> {
                PayoutsScreen(onBack = { nav.popBackStack() }, onOpenBanking = { nav.navigate(BankingDetailsRoute) })
            }
            composable<BankingDetailsRoute> { BankingDetailsScreen(onBack = { nav.popBackStack() }) }
            composable<ScheduledPostsRoute> { ScheduledPostsScreen(onBack = { nav.popBackStack() }) }
            composable<SavedRoute> {
                SavedScreen(
                    onBack = { nav.popBackStack() },
                    onOpenPost = { nav.navigate(PostDetailRoute(it)) },
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenHashtag = { nav.navigate(SearchRoute("#${it.removePrefix("#")}")) },
                )
            }
            composable<SettingsRoute> { e ->
                SettingsScreen(
                    onBack = { nav.popBackStack() },
                    onSignOut = onSignOut,
                    onOpenHelpCentre = { nav.navigate(HelpCentreRoute()) },
                    onOpenContactSupport = { nav.navigate(HelpCentreRoute(contact = true)) },
                    initialSection = e.toRoute<SettingsRoute>().section,
                )
            }
            composable<SettingsV2Route> { e ->
                SettingsV2Screen(
                    openPage = e.toRoute<SettingsV2Route>().page,
                    onBack = { nav.popBackStack() },
                    // The server has no settings endpoint yet: swap in today's screen (A3.4).
                    onFallback = {
                        nav.navigate(SettingsRoute()) { popUpTo<SettingsV2Route> { inclusive = true } }
                    },
                    onSignOut = onSignOut,
                    onOpenHelp = { contact, bug -> nav.navigate(HelpCentreRoute(contact = contact, bug = bug)) },
                    onOpenPremium = { nav.navigate(PremiumRoute) },
                )
            }
            composable<HelpCentreRoute> { e ->
                val help = e.toRoute<HelpCentreRoute>()
                HelpCentreScreen(
                    onBack = { nav.popBackStack() },
                    toContact = help.contact || help.bug,
                    type = if (help.bug) SupportTicketType.BUG else SupportTicketType.GENERAL,
                )
            }

            // ── Refer & User Fest ──
            // One view-model for all four destinations, scoped to the hub's
            // back-stack entry: a claim made on the Joining page has to leave
            // the hub behind it showing "Claimed", and two view-models could
            // not agree on that.
            composable<ReferRoute> { entry ->
                val vm = referViewModel(nav, entry)
                ReferHubScreen(
                    vm = vm,
                    onBack = { nav.popBackStack() },
                    onOpenJoining = { nav.navigate(ReferJoiningRoute) { launchSingleTop = true } },
                    onOpenDiwali = { nav.navigate(ReferDiwaliRoute) { launchSingleTop = true } },
                    onOpenFest = { nav.navigate(ReferFestRoute) { launchSingleTop = true } },
                )
            }
            composable<ReferJoiningRoute> { entry ->
                ReferJoiningScreen(
                    vm = referViewModel(nav, entry),
                    onBack = { nav.popBackStack() },
                    onHome = { nav.popBackStack(ReferRoute, inclusive = false) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                )
            }
            composable<ReferDiwaliRoute> { entry ->
                ReferDiwaliScreen(
                    vm = referViewModel(nav, entry),
                    onBack = { nav.popBackStack() },
                    onHome = { nav.popBackStack(ReferRoute, inclusive = false) },
                    onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
                    onOpenTool = { nav.navigate(ToolDetailRoute(it)) { launchSingleTop = true } },
                    onUpload = { nav.navigate(PublishToolRoute) { launchSingleTop = true } },
                )
            }
            composable<ReferFestRoute> {
                ReferFestScreen(
                    onBack = { nav.popBackStack() },
                    onHome = { nav.popBackStack(ReferRoute, inclusive = false) },
                )
            }
        }
        }

        // A drop still uploading shows on every screen; Drops draws its own.
        val uploading = drops?.upload?.collectAsStateWithLifecycle()?.value
        val onDrops = nav.currentBackStackEntryAsState().value?.destination?.hasRoute<DropsRoute>() == true
        if (uploading != null && !onDrops) {
            UploadBanner(uploading, Modifier.align(Alignment.TopCenter).statusBarsPadding())
        }

        // Item 3, A2.4: "Add to your drop". Hosted here for the same reason as
        // the viewer — the store lives here, and it must cover the chat.
        dropsReshare?.let { dropId ->
            if (drops == null) {
                dropsReshare = null
            } else {
                DropReshareComposer(store = drops, dropId = dropId, onClose = { dropsReshare = null })
            }
        }

        // Item 3: the viewer opened from a profile ring or a chat card. It
        // closes back to that screen, never to the Drops page.
        dropsOpen?.let { request ->
            if (drops == null) {
                dropsOpen = null
            } else {
                DropsOpenHost(
                    store = drops,
                    request = request,
                    onClose = { dropsOpen = null },
                    onOpenProfile = { handle ->
                        dropsOpen = null
                        nav.navigate(ProfileRoute(handle))
                    },
                    onDropIn = { eventId ->
                        dropsOpen = null
                        nav.navigate(DropsRoute) { popUpTo<SocialRoute>(); launchSingleTop = true }
                    },
                )
            }
        }

        // Add / create another account without signing out. Rendered above the
        // NavHost so it covers the app; SessionManager saves the new account to
        // MultiAccountStore on success, which is what feeds the switcher above.
        if (addAccountMode != null) {
            // This overlay sits OUTSIDE the NavHost, so it needs the same
            // status/navigation-bar insets the NavHost applies to every other screen.
            Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background).statusBarsPadding().navigationBarsPadding()) {
                if (addAccountMode == "signup") {
                    SignupScreen(onClose = { addAccountMode = null })
                } else {
                    LoginScreen(
                        onClose = { addAccountMode = null },
                        onForgotPassword = { addAccountMode = null },
                        onSignUp = { addAccountMode = "signup" },
                    )
                }
            }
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
    /** Item 3, A3: the avatar's drop ring was tapped. Null when Drops is off. */
    onOpenUserDrops: ((String) -> Unit)? = null,
) {
    val settingsContext = LocalContext.current
    ProfileScreen(
        username = username,
        onOpenPost = { nav.navigate(PostDetailRoute(it)) },
        onOpenProfile = { nav.navigate(ProfileRoute(it)) { launchSingleTop = true } },
        onOpenHashtag = { nav.navigate(SearchRoute("#${it.removePrefix("#")}")) },
        onOpenFollowers = { nav.navigate(FollowersRoute(it, followers = true)) },
        onOpenFollowing = { nav.navigate(FollowersRoute(it, followers = false)) },
        onOpenProfileViews = { nav.navigate(ProfileViewsRoute(it)) },
        onOpenEdit = { nav.navigate(EditProfileRoute) },
        onOpenConversation = { nav.navigate(ConversationRoute(it)) },
        // These were previously omitted, so they silently fell back to the
        // no-op defaults — which is why the profile empty-state buttons
        // ("Create your first post", "Publish your first tool") rendered but
        // did nothing when tapped.
        onCreatePost = { nav.navigate(ComposeRoute()) },
        onOpenManageProjects = { nav.navigate(ManageProjectsRoute) },
        onOpenPublishTool = { nav.navigate(PublishToolRoute) },
        onOpenBlockedSettings = { nav.navigate(SettingsRoute(section = "blocked")) },
        // The "Verify" pill: Settings & Privacy, opened on the Verification
        // section, which is the only place that knows the live state.
        onOpenVerification = { nav.navigate(settingsDestination(settingsContext, page = "verification")) },
        onOpenVideo = { nav.navigate(VideosRoute(startPostId = it)) },
        onOpenDrawer = onOpenDrawer,
        onBack = onBack,
        onOpenUserDrops = onOpenUserDrops,
    )
}

/**
 * Subscription gate for dashboard/analytics destinations — free-tier users see
 * an upgrade prompt (with a path to Premium) instead of the screen. Mirrors the
 * web's SubscriberRoute.
 */
@Composable
private fun SubscriberGate(
    nav: androidx.navigation.NavHostController,
    content: @Composable () -> Unit,
) {
    val tier = LocalCurrentUser.current?.subscriptionTier ?: com.lokips.android.data.model.SubscriptionTier.FREE
    if (tier != com.lokips.android.data.model.SubscriptionTier.FREE) {
        content()
        return
    }
    val colors = com.lokips.android.ui.theme.LokipsTheme.colors
    androidx.compose.foundation.layout.Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(horizontal = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            "Dashboard is a subscriber feature",
            style = com.lokips.android.ui.theme.LokipsType.sans(20, FontWeight.Bold),
            color = colors.ink,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        androidx.compose.foundation.layout.Spacer(Modifier.height(10.dp))
        Text(
            "Analytics and revenue dashboards are available on the Portfolio and Bureaucrat plans. " +
                "Upgrade to see how your posts, tools, and audience are performing.",
            style = com.lokips.android.ui.theme.LokipsType.sans(14),
            color = colors.muted,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        androidx.compose.foundation.layout.Spacer(Modifier.height(20.dp))
        androidx.compose.material3.Button(onClick = { nav.navigate(PremiumRoute) }) {
            Text("View subscription plans")
        }
        androidx.compose.foundation.layout.Spacer(Modifier.height(8.dp))
        androidx.compose.material3.TextButton(onClick = { nav.popBackStack() }) {
            Text("Go back", color = colors.muted)
        }
    }
}

/**
 * The Refer section's shared view-model, scoped to the hub's back-stack entry
 * so all four destinations get the same one.
 *
 * The fallback to [entry] matters: a notification or a deep link can land on a
 * campaign page with no hub behind it, and `getBackStackEntry` throws there.
 * That page then owns its own view-model, which is correct — there is no hub
 * to keep in step with.
 */
@Composable
private fun referViewModel(nav: NavHostController, entry: NavBackStackEntry): ReferViewModel {
    val owner = remember(entry) { runCatching { nav.getBackStackEntry(ReferRoute) }.getOrNull() } ?: entry
    return hiltViewModel(owner)
}
