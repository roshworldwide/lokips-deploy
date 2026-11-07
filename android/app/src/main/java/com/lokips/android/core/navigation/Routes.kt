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
 * Hashtag taps use this so they land on the SAME Posts/Web Network/People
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

/**
 * Send video / Send post — share spec §1. The media details ride in the route
 * rather than being re-fetched: the caller (feed card or reels player) already
 * has the post in hand, and §1's preview must render immediately.
 */
@Serializable data class SendPostRoute(
    val postId: String,
    val mediaUrl: String? = null,
    val isVideo: Boolean = false,
    val authorHandle: String = "",
    val authorAvatarUrl: String? = null,
    /** The clip itself, for tap-to-play — [mediaUrl] may be a poster image. */
    val videoUrl: String? = null,
)

@Serializable data class ProfileRoute(val username: String)
@Serializable data class HashtagRoute(val tag: String)

// Phase 3 — Marketplace
@Serializable data class ToolDetailRoute(val idOrSlug: String)
@Serializable data object PublishToolRoute
@Serializable data class EditToolRoute(val id: String)
@Serializable data class CollaborationRoute(val toolId: String)
@Serializable data object CampaignWizardRoute
@Serializable data class CampaignAnalyticsRoute(val campaignId: String)
@Serializable data object BankingDetailsRoute
@Serializable data object ServicesListRoute
@Serializable data class ServiceDetailRoute(val serviceId: String)
/**
 * The Clips player (shown to users as "Clips"). [startPostId] opens it on that
 * post's video — a feed video or a Search clip tile — with the stream after it.
 */
@Serializable data class VideosRoute(val startPostId: String? = null)
/**
 * Help & support, one screen: the Help Centre's answers, then writing to the team
 * and asking for a call. It replaced the Support hub, New ticket and Request a
 * callback screens. [contact] opens it scrolled to that last section; [bug]
 * preselects "Report a Bug" as the ticket's category.
 */
@Serializable data class HelpCentreRoute(val contact: Boolean = false, val bug: Boolean = false)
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
/** Drops (experimental) — the Social bar's middle item, only when BuildConfig.DROPS_ENABLED. */
@Serializable data object DropsRoute
@Serializable data object ToolsRoute
@Serializable data object InnovationRoute
@Serializable data object ManageProjectsRoute
@Serializable data object CompaniesRoute
@Serializable data object AdsRoute
@Serializable data object RevenueAnalyticsRoute
@Serializable data object PayoutsRoute
@Serializable data object PremiumRoute
@Serializable data object SavedRoute
@Serializable data object ScheduledPostsRoute
@Serializable data class SettingsRoute(val section: String? = null)
/**
 * Settings & Privacy v2 (handoff item 1). [page] opens straight on a sub-page
 * ("notifications", "blocked"…); every page after it is a stack inside the one
 * route, so the next page never needs a destination of its own.
 */
@Serializable data class SettingsV2Route(val page: String? = null)

// ── Refer & User Fest (Lokips_Refer_Android pack, 4 Nov 2026) ───────────────
// The hub and its three pages. Separate destinations rather than one route
// with a page argument, because the header's "Refer & User Fest" title pops
// back to the hub and the system back button has to do the same.
/** Hub: Joining gift, Diwali Gift, User Fest. */
@Serializable data object ReferRoute
@Serializable data object ReferJoiningRoute
@Serializable data object ReferDiwaliRoute
@Serializable data object ReferFestRoute
