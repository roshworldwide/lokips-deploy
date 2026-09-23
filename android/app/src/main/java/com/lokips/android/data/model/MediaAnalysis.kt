package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Web Network media analysis — upload a video/image with an optional text
 * query and get back the same Insight → Guidance → Tools shape as a text
 * search. Mirrors the web client (`src/lib/api/mediaAnalysis.ts`) and the
 * backend contract at `POST /web-network/{upload-media,analyze-media}`.
 * [PostMediaType] doubles as the image/video discriminator — same two values.
 */

@Serializable
data class UploadMediaResponse(
    val mediaUrl: String,
    val expiresAt: Long? = null,
)

@Serializable
data class AnalyzeMediaPayload(
    val mediaUrl: String,
    val mediaType: PostMediaType,
    val userQuery: String? = null,
)

/** One step of the media-analysis Guidance block — richer than the text-search [GuidanceStep]. */
@Serializable
data class MediaGuidanceStep(
    val step: Int = 0,
    /** "Start here" | "Next steps" | "Go deeper" — present when the model wrote it. */
    val phase: String? = null,
    val title: String = "",
    val description: String = "",
    val category: String? = null,
)

/** A tool row matched from the Lokips database for this analysis. */
@Serializable
data class MediaTool(
    val id: String,
    val name: String,
    val category: String,
    val tier: String? = null,
    val description: String? = null,
    @SerialName("logo_url") val logoUrl: String? = null,
    val website: String? = null,
)

@Serializable
data class DifficultyRealityCheck(
    val level: String? = null,
    val timeEstimate: String? = null,
    val budgetEstimate: String? = null,
    val beginnerFriendly: Boolean? = null,
    val note: String? = null,
)

@Serializable
data class UsageRemaining(
    val videos: Int = 0,
    val images: Int = 0,
)

@Serializable
data class MediaAnalysisResult(
    val success: Boolean = true,
    val aiInsight: String = "",
    val difficultyRealityCheck: DifficultyRealityCheck? = null,
    val guidance: List<MediaGuidanceStep> = emptyList(),
    val tools: List<MediaTool> = emptyList(),
    val beginnerFriendlyStartingPoint: String? = null,
    val usageRemaining: UsageRemaining? = null,
)
