package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/** `GET /analytics/dashboard`. */
@Serializable
data class AnalyticsDashboard(
    val overview: Overview,
    val topPosts: List<TopPost>,
) {
    @Serializable
    data class Overview(
        val totalPosts: Int,
        val totalLikes: Int,
        val totalReposts: Int,
        val totalImpressions: Int,
        val totalFollowers: Int,
        val totalTools: Int,
        val profileViews: Int,
    )

    @Serializable
    data class TopPost(
        val id: String,
        val content: String,
        val likes: Int,
        val impressions: Int,
    )
}

/**
 * `GET /analytics/revenue`.
 * Backend's revenue rate: 0.15 per post impression + 0.50 per ad impression.
 */
@Serializable
data class RevenueSummary(
    val posts: ImpressionsBlock,
    val ads: ImpressionsBlock,
    val total: Total,
) {
    @Serializable
    data class ImpressionsBlock(
        val impressions: Int,
    )

    @Serializable
    data class Total(
        val estimatedInr: Double,
    )
}
