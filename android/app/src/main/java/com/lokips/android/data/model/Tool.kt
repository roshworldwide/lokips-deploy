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

    // Viewer-aware counts + state. decorateTool sends likesCount/savesCount but
    // not the viewer's like/save state, so those default to false.
    @SerialName("likesCount") val likes: Int,
    @SerialName("savesCount") val saves: Int,
    @SerialName("commentsCount") val comments: Int = 0,
    val isLiked: Boolean = false,
    val isSaved: Boolean = false,
)

@Serializable
data class ToolListEnvelope(
    val tools: List<Tool>,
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
