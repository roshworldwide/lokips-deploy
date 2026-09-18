package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class SearchResults(
    val users: List<User>? = null,
    val posts: List<Post>? = null,
    val hashtag: String? = null,
    val hashtagPosts: List<Post>? = null,
    val tools: List<Tool>? = null,
    val clubs: List<SearchClub>? = null,
)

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
data class TrendingTopic(
    val tag: String,
    val count: Int,
)

@Serializable
data class TrendingTopicsResponse(
    val topics: List<TrendingTopic> = emptyList(),
)

enum class SearchScope(val rawValue: String) {
    ALL("all"),
    PEOPLE("users"),
    POSTS("posts"),
    HASHTAGS("hashtags"),
    TOOLS("tools"),
    CLUBS("clubs"),
    WHO_TO_FOLLOW("users");

    val label: String
        get() = when (this) {
            ALL -> "All"
            PEOPLE -> "People"
            POSTS -> "Posts"
            HASHTAGS -> "Tags"
            TOOLS -> "Web Network"
            CLUBS -> "Clubs"
            WHO_TO_FOLLOW -> "Who to Follow"
        }
}
