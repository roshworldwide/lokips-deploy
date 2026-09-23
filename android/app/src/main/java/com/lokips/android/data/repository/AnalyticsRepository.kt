package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AnalyticsDashboard
import com.lokips.android.data.model.BestTimeToPost
import com.lokips.android.data.model.ImpressionSeries
import com.lokips.android.data.model.RevenueSummary
import com.lokips.android.data.model.ToolViewers
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/analytics/` — port of iOS `AnalyticsService`. */
@Singleton
class AnalyticsRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun dashboard(): AnalyticsDashboard =
        apiCall(json) { api.analyticsDashboard() }

    suspend fun revenue(): RevenueSummary =
        apiCall(json) { api.analyticsRevenue() }

    /** Daily impression buckets for the last [days] days (UTC-midnight aligned). */
    suspend fun impressions(days: Int = 30): ImpressionSeries =
        apiCall(json) { api.analyticsImpressions(days) }

    /** "Best Time to Post", descending by score; empty until there's engagement. */
    suspend fun bestTimeToPost(days: Int = 30): BestTimeToPost =
        apiCall(json) { api.analyticsBestTime(days) }

    /** Who has been viewing my tools over the last [days] days. */
    suspend fun toolViewers(days: Int = 30): ToolViewers =
        apiCall(json) { api.analyticsToolViewers(days) }
}
