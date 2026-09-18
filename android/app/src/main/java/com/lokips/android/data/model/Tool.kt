package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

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
    val tags: List<String> = emptyList(),

    val publisherName: String? = null,
    val publisherHandle: String? = null,
    val publisherAvatar: String? = null,

    @SerialName("likesCount") val likes: Int,
    @SerialName("savesCount") val saves: Int,
    @SerialName("commentsCount") val comments: Int = 0,
    @SerialName("viewsCount") val views: Int = 0,
    @SerialName("collaboratorsCount") val collaborators: Int = 0,
    val isLiked: Boolean = false,
    val isSaved: Boolean = false,

    val myCollaborationStatus: String = "none",
)

@Serializable
data class SearchAnswer(
    val title: String? = null,
    val content: String,
)

@Serializable
data class GuidanceStep(
    val title: String = "",
    val body: String = "",
)

@Serializable
data class InsightSection(
    val category: String,
    val toolIds: List<String> = emptyList(),
)

@Serializable
data class AiInsightMeta(
    val insight: String,
    val guidance: List<GuidanceStep> = emptyList(),
    val recommendedTools: List<String> = emptyList(),
    val sections: List<InsightSection> = emptyList(),
)

@Serializable
data class ToolSearchMeta(
    val correctedQuery: String? = null,
    val answer: SearchAnswer? = null,
    val aiInsight: AiInsightMeta? = null,
)

@Serializable
data class ToolListEnvelope(
    val tools: List<Tool>,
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
