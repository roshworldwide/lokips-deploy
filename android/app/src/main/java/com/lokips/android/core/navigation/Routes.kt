package com.lokips.android.core.navigation

import com.lokips.android.data.model.Post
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
 * rather than being re-fetched: the caller (any post card with media, the post
 * page, or the Clips player) already has the post in hand, and §1's preview
 * must render immediately. Build it with `sendPostRoute(post)` / from a reel.
 */
@Serializable data class SendPostRoute(
    val postId: String,
    val mediaUrl: String? = null,
    val isVideo: Boolean = false,
    val authorHandle: String = "",
    val authorAvatarUrl: String? = null,
    /** The clip itself, for tap-to-play — [mediaUrl] may be a poster image. */
    val videoUrl: String? = null,
    /** The first media item's size from the post's `mediaMeta`, when known — shapes the preview at once. */
    val mediaWidth: Int? = null,
    val mediaHeight: Int? = null,
)

/**
 * The Send screen for [post], or null for a text-only post — which keeps the
 * system share sheet on Android (Blank 67 P-c; iOS does the same). A photo
 * post opens it as "Send post", a clip (legacy ones included) as "Send video".
 */
fun sendPostRoute(post: Post): SendPostRoute? {
    val first = post.heroMediaUrl ?: return null
    val size = post.mediaMeta.firstOrNull()?.takeIf { it.isKnown }
    return SendPostRoute(
        postId = post.id,
        mediaUrl = first,
        isVideo = post.isVideo,
        authorHandle = post.authorHandle,
        authorAvatarUrl = post.authorAvatar,
        videoUrl = first.takeIf { post.isVideo },
        mediaWidth = size?.width,
        mediaHeight = size?.height,
    )
}

@Serializable data class ProfileRoute(val username: String)
@Serializable data class HashtagRoute(val tag: String)

// Phase 3 — Marketplace
@Serializable data class ToolDetailRoute(val idOrSlug: String)
@Serializable data object PublishToolRoute
@Serializable data class EditToolRoute(val id: String)
@Serializable data class CollaborationRoute(val toolId: String)
/** An L.Topic's thread by slug; [focusOpinionId] highlights one opinion, [compose] opens the write sheet. */
@Serializable data class LTopicRoute(val slug: String, val focusOpinionId: String? = null, val compose: Boolean = false)
@Serializable data object MyOpinionsRoute
@Serializable data object CreateLTopicRoute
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
@Serializable data object FileTicketRoute
@Serializable data object RequestCallbackRoute
@Serializable data object HelpCentreRoute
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
@Serializable data object OpinionsRoute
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
@Serializable data object SupportRoute
