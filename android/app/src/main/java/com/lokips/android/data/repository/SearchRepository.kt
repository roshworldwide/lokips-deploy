package com.lokips.android.data.repository

import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.SearchNewsResponse
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.TrendingPage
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

    /**
     * One server-sorted, server-paged slice of the Posts results. [sort] is "latest" or
     * "top"; [offset] is how many were already loaded. A leading `#` searches hashtags.
     */
    suspend fun posts(query: String, sort: String, offset: Int, limit: Int = 25): List<com.lokips.android.data.model.Post> =
        apiCall(json) {
            val q = query.trim()
            val isHashtag = q.startsWith("#")
            val res = api.search(
                q = if (isHashtag) q.removePrefix("#") else q,
                type = (if (isHashtag) SearchScope.HASHTAGS else SearchScope.POSTS).wire,
                limit = limit, sort = sort, offset = offset,
            )
            (res.posts.orEmpty() + res.hashtagPosts.orEmpty()).distinctBy { it.id }
        }

    /**
     * Search results' Clips tab: video posts whose caption has [query] as a
     * keyword or a #hashtag, most watched first (`GET /search?type=clips`). The
     * query goes as typed — the server reads a leading `#` as a hashtag.
     */
    suspend fun clips(query: String, limit: Int = 30): List<com.lokips.android.data.model.Post> =
        apiCall(json) { api.search(q = query.trim(), type = SearchScope.CLIPS.wire, limit = limit).clips.orEmpty() }

    /** Ranked trending hashtags (`GET /trending/topics`) — [trending]'s fallback. */
    suspend fun trendingTopics(): List<TrendingTopic> =
        apiCall(json) { api.trendingTopics().topics }

    /**
     * Search's Trending tab (`GET /trending`): the admin-curated hero card plus
     * the ranked hashtags with their categories. A server that predates the
     * route (or any failure of it) falls back to `/trending/topics` — same
     * ranking, no hero, no categories.
     */
    suspend fun trending(): TrendingPage =
        try {
            val r = apiCall(json) { api.searchTrending() }
            TrendingPage(r.hero, r.list.map { TrendingTopic(it.hashtag.removePrefix("#"), it.postCount, it.category, it.spark) })
        } catch (_: ApiError) {
            TrendingPage(null, trendingTopics())
        }

    /** Search's News tab cards (`GET /news`), shown above the `posts/news` feed. */
    suspend fun newsCards(): SearchNewsResponse =
        apiCall(json) { api.searchNews() }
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
        SearchScope.CLIPS -> "clips"
        SearchScope.CLUBS -> "clubs"
    }
