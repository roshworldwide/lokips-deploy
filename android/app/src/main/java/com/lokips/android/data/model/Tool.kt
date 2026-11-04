package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Mirrors `decorateTool(row, …)` from `backend/src/routes/tools.routes.ts`.
 * Tools are the "Services" surface in the web app — name historical, the
 * data model is shared.
 *
 * decorateTool's JSON keys differ from these property names
 * (sellerId/imageUrl/likesCount/savesCount/commentsCount). tags/isLiked/isSaved
 * ARE sent and decode by name; their defaults are just a fallback if absent.
 */
@Serializable
data class Tool(
    val id: String,
    @SerialName("sellerId") val ownerId: String,
    val name: String,
    val slug: String,
    val tagline: String,
    val description: String,
    val category: String? = null,
    @SerialName("imageUrl") val image: String? = null,
    val websiteUrl: String? = null,
    val priceInr: Int,
    val isPublished: Boolean,
    val createdAt: Long,
    val tags: List<String> = emptyList(),          // decorateTool doesn't send tags → default

    // Publisher (seller) info — shown in the Web Network card header.
    val publisherName: String? = null,
    val publisherHandle: String? = null,
    val publisherAvatar: String? = null,
    /** Badges after the publisher's name (item 6). A seed tool's publisher has none. */
    val publisherIsVerified: Boolean = false,
    val publisherPlan: SubscriptionTier = SubscriptionTier.FREE,

    // Viewer-aware counts + state. decorateTool sends likesCount/savesCount but
    // not the viewer's like/save state, so those default to false.
    @SerialName("likesCount") val likes: Int,
    @SerialName("savesCount") val saves: Int,
    @SerialName("commentsCount") val comments: Int = 0,
    /** Real, server-counted views (migration 024) — was always 0 before. */
    @SerialName("viewsCount") val views: Int = 0,
    @SerialName("collaboratorsCount") val collaborators: Int = 0,
    val isLiked: Boolean = false,
    val isSaved: Boolean = false,

    // The viewer's own collaboration-request state on this tool:
    // "none" | "pending" | "accepted" | "rejected".
    val myCollaborationStatus: String = "none",
)

/** LLM-written search answer from the backend; null when the LLM layer is off. */
@Serializable
data class SearchAnswer(
    val title: String? = null,
    val content: String,
)

/** One step of the AI Guidance block. */
@Serializable
data class GuidanceStep(
    val title: String = "",
    val body: String = "",
)

/** A category group inside AI-planned search results. */
@Serializable
data class InsightSection(
    val category: String,
    val toolIds: List<String> = emptyList(),
)

/**
 * Category-aware structured insight: the query was classified (single tool
 * category vs a multi-category workflow), real tools were fetched per
 * category, and the model wrote an AI Insight + step-by-step Guidance.
 * Rendered iOS-style: Insight card → Guidance card → Recommended tools →
 * grouped tool cards.
 */
@Serializable
data class AiInsightMeta(
    val insight: String,
    val guidance: List<GuidanceStep> = emptyList(),
    val recommendedTools: List<String> = emptyList(),
    val sections: List<InsightSection> = emptyList(),
)

@Serializable
data class ToolSearchMeta(
    /** Set when the backend spell-corrected the query ("showing results for…"). */
    val correctedQuery: String? = null,
    /** LLM-generated answer for the query (supersedes the local template). */
    val answer: SearchAnswer? = null,
    /** Structured category-aware insight (supersedes `answer` when present). */
    val aiInsight: AiInsightMeta? = null,
)

@Serializable
data class ToolListEnvelope(
    val tools: List<Tool>,
    /** Opaque keyset cursor for the next page; null when there are no more. */
    val nextCursor: String? = null,
    val searchMeta: ToolSearchMeta? = null,
)

@Serializable
data class ToolEnvelope(
    val tool: Tool,
)

@Serializable
data class CreateToolPayload(
    val name: String,
    val tagline: String = "",
    val description: String = "",
    val category: String? = null,
    val image: String? = null,
    val websiteUrl: String? = null,
    val priceInr: Int = 0,
    val isPublished: Boolean = false,
    val tags: List<String> = emptyList(),
)

@Serializable
data class UpdateToolPayload(
    val name: String? = null,
    val tagline: String? = null,
    val description: String? = null,
    val category: String? = null,
    val image: String? = null,
    val websiteUrl: String? = null,
    val priceInr: Int? = null,
    val isPublished: Boolean? = null,
    val tags: List<String>? = null,
)

// MARK: - Comments

@Serializable
data class ToolComment(
    val id: String,
    val content: String,
    val createdAt: Long,
    val author: UserStub,
)

@Serializable
data class ToolCommentListEnvelope(
    val comments: List<ToolComment>,
)

// MARK: - Collaboration requests

// `POST /tools/:id/collaborate` returns `{ requestId }` — `CollabRequestResponse`
// lives in the centralized Responses.kt.
