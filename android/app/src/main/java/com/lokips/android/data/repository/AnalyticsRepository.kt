package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AnalyticsDashboard
import com.lokips.android.data.model.RevenueSummary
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
}
