package com.lokips.android.core.navigation

import kotlinx.serialization.Serializable

/**
 * Type-safe Navigation-Compose routes — the Android parallel of iOS
 * `FeedTabView.Route` + `MoreRoute`. The five "sections" are drawer-selected
 * top-level destinations (NO bottom tab bar, matching iOS `showBottomTabBar =
 * false`); "more" destinations push onto the back stack.
 */

// Primary sections
@Serializable data object SocialRoute
/**
 * [initialQuery] set = open straight into submitted RESULTS for that query.
 * Hashtag taps use this so they land on the SAME Posts/Web Network/People/Work
 * results as a typed search, instead of a separate 3-tab screen
 * (client 2026-08-10).
 */
@Serializable data class SearchRoute(val initialQuery: String? = null)
@Serializable data object MessagesRoute
@Serializable data object ActivityRoute
@Serializable data object ProfileSelfRoute

@Serializable data class ComposeRoute(val clubId: String? = null)

// Parameterized
/** [focusReplyId] set = X-style "reply as its own thread": same post header,
 *  but only that reply + its nested replies are shown. */
@Serializable data class PostDetailRoute(val postId: String, val focusReplyId: String? = null)
@Serializable data class ProfileRoute(val username: String)
@Serializable data class HashtagRoute(val tag: String)

// Phase 3 — Marketplace & work
@Serializable data class ToolDetailRoute(val idOrSlug: String)
@Serializable data object PublishToolRoute
@Serializable data class EditToolRoute(val id: String)
@Serializable data class CollaborationRoute(val toolId: String)
@Serializable data class JobDetailRoute(val jobId: String)
@Serializable data object PostJobRoute
@Serializable data class JobApplicationsRoute(val jobId: String)
@Serializable data object JobCreditsRoute
@Serializable data class ClubDetailRoute(val idOrSlug: String)
@Serializable data object CreateClubRoute
@Serializable data class ClubAdminRoute(val clubId: String)
@Serializable data object CampaignWizardRoute
@Serializable data class CampaignAnalyticsRoute(val campaignId: String)
@Serializable data object BankingDetailsRoute
@Serializable data object ServicesListRoute
@Serializable data class ServiceDetailRoute(val serviceId: String)
/** Reels player. [startPostId] positions the pager on that post's video (feed video tap). */
@Serializable data class VideosRoute(val startPostId: String? = null)
@Serializable data object FileTicketRoute
@Serializable data object RequestCallbackRoute
@Serializable data object HelpCentreRoute
@Serializable data object ManageWorkRoute
@Serializable data object AnalyticsProRoute
@Serializable data class CompanyProfileRoute(val companyId: String)
@Serializable data object CreateCompanyRoute
@Serializable data class EditCompanyRoute(val companyId: String)

// Phase 2 — People & comms
@Serializable data object EditProfileRoute
@Serializable data class FollowersRoute(val username: String, val followers: Boolean)
@Serializable data class ProfileViewsRoute(val userId: String)
@Serializable data object NewMessageRoute
@Serializable data class ConversationRoute(val conversationId: String)

// "More" destinations (iOS MoreRoute)
@Serializable data object ClubsRoute
@Serializable data object JobsRoute
@Serializable data object ToolsRoute
@Serializable data object InnovationRoute
@Serializable data object ManageProjectsRoute
@Serializable data object CompaniesRoute
@Serializable data object AdsRoute
@Serializable data object RevenueAnalyticsRoute
@Serializable data object PayoutsRoute
@Serializable data object PremiumRoute
@Serializable data object SavedRoute
@Serializable data class SettingsRoute(val section: String? = null)
@Serializable data object SupportRoute
