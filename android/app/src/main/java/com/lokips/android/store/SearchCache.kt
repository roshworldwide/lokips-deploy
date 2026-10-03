package com.lokips.android.store

import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.TrendingTopic
import kotlinx.coroutines.CoroutineScope
import javax.inject.Inject
import javax.inject.Singleton

/** Browse sections and query results are re-fetched once older than this. */
private const val SECTION_TTL_MS = 5 * 60_000L

/** Cap on remembered queries, per map. */
private const val MAX_QUERIES = 30

private class CacheEntry<T>(val value: T, val fetchedAt: Long = System.currentTimeMillis()) {
    val isFresh: Boolean get() = System.currentTimeMillis() - fetchedAt < SECTION_TTL_MS
}

/** Access-ordered map capped at [MAX_QUERIES]. Synchronized; it is nowhere near hot. */
private class QueryCache<T> {
    private val map = object : LinkedHashMap<String, CacheEntry<T>>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, CacheEntry<T>>) =
            size > MAX_QUERIES
    }

    @Synchronized
    fun get(key: String): CacheEntry<T>? = map[key]

    @Synchronized
    fun put(key: String, value: T) {
        map[key] = CacheEntry(value)
    }

    @Synchronized
    fun clear() = map.clear()
}

/**
 * Everything the Search screen has already fetched, held for the app's lifetime.
 *
 * The screen's ViewModel dies with its nav entry, so leaving Search and coming
 * back re-ran Trending, News AND the last query every single time — the
 * reported "sections reload every time I switch tabs" (client 2026-08-16,
 * issue 6). Sections now paint from here instantly and only go to the network
 * when their entry is missing or stale. (The Clips grid is deliberately not
 * cached: it deals a new set on every visit.)
 */
@Singleton
class SearchCache @Inject constructor(
    sessionManager: SessionManager,
    @ApplicationScope scope: CoroutineScope,
) {
    class News(val posts: List<Post>, val cursor: String?)

    @Volatile private var topicsEntry: CacheEntry<List<TrendingTopic>>? = null
    @Volatile private var newsEntry: CacheEntry<News>? = null

    private val suggestionsByQuery = QueryCache<SearchResults>()
    private val resultsByQuery = QueryCache<SearchResults>()

    init {
        scope.clearOnAccountChange(sessionManager) { clear() }
    }

    // ── Browse sections ──────────────────────────────────────────────────────

    val topics: List<TrendingTopic>? get() = topicsEntry?.value
    val topicsAreFresh: Boolean get() = topicsEntry?.isFresh == true
    fun putTopics(list: List<TrendingTopic>) { topicsEntry = CacheEntry(list) }

    val news: News? get() = newsEntry?.value
    val newsIsFresh: Boolean get() = newsEntry?.isFresh == true
    fun putNews(posts: List<Post>, cursor: String?) { newsEntry = CacheEntry(News(posts, cursor)) }

    // ── Per-query ────────────────────────────────────────────────────────────

    fun suggestions(query: String): SearchResults? = suggestionsByQuery.get(key(query))?.value
    fun suggestionsAreFresh(query: String): Boolean = suggestionsByQuery.get(key(query))?.isFresh == true
    fun putSuggestions(query: String, results: SearchResults) = suggestionsByQuery.put(key(query), results)

    fun results(query: String): SearchResults? = resultsByQuery.get(key(query))?.value
    fun resultsAreFresh(query: String): Boolean = resultsByQuery.get(key(query))?.isFresh == true
    fun putResults(query: String, results: SearchResults) = resultsByQuery.put(key(query), results)

    fun clear() {
        topicsEntry = null
        newsEntry = null
        suggestionsByQuery.clear()
        resultsByQuery.clear()
    }

    private fun key(query: String) = query.trim().lowercase()
}
