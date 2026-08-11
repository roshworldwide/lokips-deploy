package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.TrendingTopic
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/search` — port of iOS `SearchService` (one round-trip, scope-driven). */
@Singleton
class SearchRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /**
     * Unified search. Mirrors the iOS hashtag special-case: a leading `#` strips
     * the prefix and forces the `hashtags` scope (the backend re-prepends `#`).
     */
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

    /** Ranked trending hashtags for the Search screen's Trending tab. */
    suspend fun trendingTopics(): List<TrendingTopic> =
        apiCall(json) { api.trendingTopics().topics }
}

/**
 * Backend `type` query value. Mirrors iOS `SearchScope.rawValue` (note `people`
 * maps to the wire value `users`). Local so this repo doesn't bind to a specific
 * accessor on the model enum.
 */
private val SearchScope.wire: String
    get() = when (this) {
        SearchScope.ALL -> "all"
        SearchScope.PEOPLE -> "users"
        SearchScope.POSTS -> "posts"
        SearchScope.HASHTAGS -> "hashtags"
        SearchScope.TOOLS -> "tools"
        SearchScope.CLUBS -> "clubs"
        SearchScope.JOBS -> "jobs"
        SearchScope.WHO_TO_FOLLOW -> "users"
    }
