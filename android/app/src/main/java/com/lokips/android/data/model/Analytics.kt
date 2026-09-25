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
        /** Optional: servers before the bot-free analytics change omit it. */
        val totalReplies: Int? = null,
    ) {
        /**
         * Likes + replies + reposts as the server counts them, bots excluded.
         * Null when the server didn't send [totalReplies], so the screen shows a
         * dash rather than a total that silently leaves replies out.
         */
        val totalEngagement: Int?
            get() = totalReplies?.let { totalLikes + it + totalReposts }

        /** Engagement as a percentage of impressions; 0 with no impressions. */
        val engagementRate: Double?
            get() = totalEngagement?.let { if (totalImpressions > 0) it * 100.0 / totalImpressions else 0.0 }
    }

    /** Likes and replies exclude bots; [replies]/[reposts] are absent on older servers. */
    @Serializable
    data class TopPost(
        val id: String,
        val content: String,
        val likes: Int,
        val impressions: Int,
        val replies: Int? = null,
        val reposts: Int? = null,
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

/**
 * `GET /analytics/impressions?days=` — one bucket per UTC day, already
 * truncated to midnight server-side so the buckets line up with the labels
 * a chart draws.
 */
@Serializable
data class ImpressionSeries(
    val days: Int,
    val series: List<Point> = emptyList(),
) {
    @Serializable
    data class Point(
        /** `yyyy-MM-dd`, alongside the epoch-millis [ts] for plotting. */
        val date: String,
        val ts: Long,
        val posts: Int,
        val tools: Int,
        val profileViews: Int,
        val total: Int,
    )
}

/**
 * `GET /analytics/best-time?days=` — when this creator's audience actually
 * engages, bucketed by weekday × hour in UTC. [slots] is descending by score
 * and empty until the account has any engagement at all.
 */
@Serializable
data class BestTimeToPost(
    val days: Int,
    val sampleSize: Int = 0,
    val slots: List<Slot> = emptyList(),
    val best: Slot? = null,
) {
    /** [dayOfWeek] is 0 = Sunday, matching Postgres `EXTRACT(DOW …)`. */
    @Serializable
    data class Slot(
        val dayOfWeek: Int,
        val hour: Int,
        val score: Int,
        val events: Int = 0,
    )
}

/**
 * `GET /analytics/tool-viewers?days=` — who has been looking at my tools.
 * [companies] is the headline list; [viewers] is everyone, for surfaces that
 * show all of them.
 */
@Serializable
data class ToolViewers(
    val days: Int,
    val companies: List<Viewer> = emptyList(),
    val viewers: List<Viewer> = emptyList(),
) {
    @Serializable
    data class Viewer(
        val id: String,
        val name: String,
        val username: String,
        val avatar: String? = null,
        val type: String? = null,
        val industry: String? = null,
        val views: Int,
        val toolsViewed: Int,
        val lastViewedAt: Long,
    )
}
