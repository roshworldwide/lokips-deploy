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
    /**
     * Video posts whose caption has the query as a keyword or a #hashtag, most
     * watched first — the results' Clips tab (`type=clips`, also in `all`).
     */
    val clips: List<Post>? = null,
    val clubs: List<SearchClub>? = null,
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

/** One trending hashtag row — `GET /trending/topics` → `{ topics: [{ tag, count }] }`. */
@Serializable
data class TrendingTopic(
    /** The hashtag WITHOUT the leading `#` (e.g. "ai"). */
    val tag: String,
    /** Number of posts carrying the tag. */
    val count: Int,
    /**
     * Politics / Sports / … / General, from `GET /trending` (the backend's
     * categorizer job). Null when the list came from `/trending/topics`.
     */
    val category: String? = null,
    /** Posts per day, last 7 days, oldest first (`GET /trending`); empty from `/trending/topics`. */
    val spark: List<Int> = emptyList(),
)

@Serializable
data class TrendingTopicsResponse(
    val topics: List<TrendingTopic> = emptyList(),
)

/**
 * An admin-curated Search card — `GET /trending` → `hero`, `GET /news` →
 * `heroes` / `features` — published from the Lokips Admin panel. snake_case on
 * the wire: these two routes share the panel's contract, unlike the rest of
 * /api/v1.
 */
@Serializable
data class HeroCard(
    val id: Int = 0,
    /** `topic_broadcast` (tap → the [hashtag]'s results) or `external_article` (tap → [articleUrl]). */
    val kind: String = "",
    @SerialName("badge_label") val badgeLabel: String = "",
    /** `blue` / `dark` / `red`; anything else renders blue. */
    @SerialName("badge_color") val badgeColor: String = "blue",
    val headline: String = "",
    /** With the leading `#`. */
    val hashtag: String? = null,
    @SerialName("article_url") val articleUrl: String? = null,
    val chips: List<String> = emptyList(),
    @SerialName("post_count") val postCount: Int = 0,
    @SerialName("cta_label") val ctaLabel: String = "",
) {
    val isArticle: Boolean get() = kind == "external_article"

    /**
     * [articleUrl] only if it is http(s). The server already refuses anything
     * else, but this URL leaves the app on a tap, so check again.
     */
    val webUrl: String?
        get() = articleUrl?.trim()?.takeIf {
            val scheme = it.substringBefore(':', "").lowercase()
            scheme == "http" || scheme == "https"
        }
}

/** `GET /trending` — `list` is `/trending/topics`' ranking, with categories. */
@Serializable
data class SearchTrendingResponse(
    val hero: HeroCard? = null,
    val list: List<SearchTrendingRow> = emptyList(),
)

@Serializable
data class SearchTrendingRow(
    /** With the leading `#`. */
    val hashtag: String = "",
    @SerialName("post_count") val postCount: Int = 0,
    val category: String? = null,
    /** Posts per day, last 7 days, oldest first — the row's sparkline. Absent on an older server. */
    val spark: List<Int> = emptyList(),
)

/** `GET /news` — 0–2 hero cards, then 0–3 "More stories" rows, both in slot order. */
@Serializable
data class SearchNewsResponse(
    val heroes: List<HeroCard> = emptyList(),
    val features: List<HeroCard> = emptyList(),
)

/** Search's Trending tab, resolved: the curated hero (null = none live) and the ranked list. */
data class TrendingPage(val hero: HeroCard?, val topics: List<TrendingTopic>)

/** What kind of search the user is performing. Mirrors backend `type` enum. */
enum class SearchScope(val rawValue: String) {
    ALL("all"),
    PEOPLE("users"),   // backend uses "users"; UI labels it "People"
    POSTS("posts"),
    HASHTAGS("hashtags"),
    TOOLS("tools"),
    CLIPS("clips"),
    CLUBS("clubs");

    val label: String
        get() = when (this) {
            ALL -> "All"
            PEOPLE -> "People"
            POSTS -> "Posts"
            HASHTAGS -> "Tags"
            TOOLS -> "Tools"
            CLIPS -> "Clips"
            CLUBS -> "Clubs"
        }
}
