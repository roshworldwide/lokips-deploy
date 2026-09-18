package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.TrendingTopic
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SearchRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun search(
        query: String,
        scope: SearchScope = SearchScope.ALL,
        limit: Int = 20,
    ): SearchResults =
        apiCall(json) {
            val q = query.trim()
            val isHashtag = q.startsWith("#")
            val effectiveQuery = if (isHashtag) q.removePrefix("#") else q
            val effectiveScope = if (isHashtag) SearchScope.HASHTAGS else scope
            api.search(q = effectiveQuery, type = effectiveScope.wire, limit = limit)
        }

    suspend fun trendingTopics(): List<TrendingTopic> =
        apiCall(json) { api.trendingTopics().topics }
}

private val SearchScope.wire: String
    get() = when (this) {
        SearchScope.ALL -> "all"
        SearchScope.PEOPLE -> "users"
        SearchScope.POSTS -> "posts"
        SearchScope.HASHTAGS -> "hashtags"
        SearchScope.TOOLS -> "tools"
        SearchScope.CLUBS -> "clubs"
        SearchScope.WHO_TO_FOLLOW -> "users"
    }
