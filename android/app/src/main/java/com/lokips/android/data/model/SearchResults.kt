package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Mirrors `GET /search` response. Every field is nullable because the
 * response shape varies with the `type` query param.
 */
@Serializable
data class SearchResults(
    val users: List<User>? = null,
    val posts: List<Post>? = null,
    /**
     * Echoes the queried hashtag (server prepends `#` and lowercases) when
     * the query starts with `#`. Used to render the "Trending: #xyz" header.
     */
    val hashtag: String? = null,
    val hashtagPosts: List<Post>? = null,
    /** FULL decorated tool cards (backend upgraded 2026-07-27) — the results
     *  page renders the card itself, not just a name. */
    val tools: List<Tool>? = null,
    val clubs: List<SearchClub>? = null,
    val jobs: List<SearchJob>? = null,
)

/** /search returns raw club rows (snake_case). */
@Serializable
data class SearchClub(
    val id: String,
    val name: String,
    val slug: String? = null,
    val description: String? = null,
    val category: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
)

@Serializable
data class SearchJob(
    val id: String,
    val title: String,
    val company: String? = null,
    val location: String? = null,
    val mode: String? = null,
    val type: String? = null,
)

/** One trending hashtag row — `GET /trending/topics` → `{ topics: [{ tag, count }] }`. */
@Serializable
data class TrendingTopic(
    /** The hashtag WITHOUT the leading `#` (e.g. "ai"). */
    val tag: String,
    /** Number of posts carrying the tag. */
    val count: Int,
)

@Serializable
data class TrendingTopicsResponse(
    val topics: List<TrendingTopic> = emptyList(),
)

/** What kind of search the user is performing. Mirrors backend `type` enum. */
enum class SearchScope(val rawValue: String) {
    ALL("all"),
    PEOPLE("users"),   // backend uses "users"; UI labels it "People"
    POSTS("posts"),
    HASHTAGS("hashtags"),
    TOOLS("tools"),
    CLUBS("clubs"),
    JOBS("jobs"),
    // Reuses the user-search endpoint; surfaced as recommended accounts to follow.
    WHO_TO_FOLLOW("users");

    val label: String
        get() = when (this) {
            ALL -> "All"
            PEOPLE -> "People"
            POSTS -> "Posts"
            HASHTAGS -> "Tags"
            TOOLS -> "Web Network"   // web product naming for the AI-tools tab
            CLUBS -> "Clubs"
            JOBS -> "Work"           // web labels the jobs tab "Work"
            WHO_TO_FOLLOW -> "Who to Follow"
        }
}
