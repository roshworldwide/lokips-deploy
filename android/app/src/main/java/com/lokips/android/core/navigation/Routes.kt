package com.lokips.android.core.navigation

import kotlinx.serialization.Serializable

@Serializable data object SocialRoute
@Serializable data class SearchRoute(val initialQuery: String? = null)
@Serializable data object MessagesRoute
@Serializable data object ActivityRoute
@Serializable data object ProfileSelfRoute

@Serializable data class ComposeRoute(val clubId: String? = null)

@Serializable data class PostDetailRoute(val postId: String, val focusReplyId: String? = null)
@Serializable data class ProfileRoute(val username: String)
@Serializable data class HashtagRoute(val tag: String)

@Serializable data class ToolDetailRoute(val idOrSlug: String)
@Serializable data object PublishToolRoute
@Serializable data class EditToolRoute(val id: String)
@Serializable data class CollaborationRoute(val toolId: String)
@Serializable data class ClubDetailRoute(val idOrSlug: String)
@Serializable data object CreateClubRoute
@Serializable data class ClubAdminRoute(val clubId: String)
@Serializable data object CampaignWizardRoute
@Serializable data class CampaignAnalyticsRoute(val campaignId: String)
@Serializable data object BankingDetailsRoute
@Serializable data object ServicesListRoute
@Serializable data class ServiceDetailRoute(val serviceId: String)
@Serializable data class VideosRoute(val startPostId: String? = null)
@Serializable data object FileTicketRoute
@Serializable data object RequestCallbackRoute
@Serializable data object HelpCentreRoute
@Serializable data object AnalyticsProRoute
@Serializable data class CompanyProfileRoute(val companyId: String)
@Serializable data object CreateCompanyRoute
@Serializable data class EditCompanyRoute(val companyId: String)

@Serializable data object EditProfileRoute
@Serializable data class FollowersRoute(val username: String, val followers: Boolean)
@Serializable data class ProfileViewsRoute(val userId: String)
@Serializable data object NewMessageRoute
@Serializable data class ConversationRoute(val conversationId: String)

@Serializable data object ClubsRoute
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
