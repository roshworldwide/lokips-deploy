package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Author block nested inside an [InnovationIdea]. decorateIdea() sends this as
 * `author: { id, name, username, avatar } | null`.
 */
@Serializable
data class InnovationAuthor(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

/**
 * Mirrors `decorateIdea(...)` from `backend/src/routes/innovation.routes.ts`.
 *
 * decorate() nests the author as `author: { id, name, username, avatar } | null`.
 * We hold it as a nested [InnovationAuthor] and expose the flattened author*
 * accessors the views read. When the backend sends `author: null`, the
 * accessors fall back to the same defaults the iOS decoder used.
 */
@Serializable
data class InnovationIdea(
    val id: String,
    val title: String,
    val body: String,
    val tags: List<String>,
    val createdAt: Long,
    /** Viewer-aware: whether the signed-in user has saved this idea. */
    val isSaved: Boolean = false,
    val author: InnovationAuthor? = null,
) {
    val userId: String get() = author?.id ?: ""
    val authorName: String get() = author?.name ?: "Unknown"
    val authorHandle: String get() = author?.username ?: ""
    val authorAvatar: String? get() = author?.avatar
}

@Serializable
data class InnovationIdeaListEnvelope(
    val ideas: List<InnovationIdea>,
)

@Serializable
data class InnovationIdeaEnvelope(
    val idea: InnovationIdea,
)

@Serializable
data class CreateInnovationIdeaPayload(
    val title: String,
    val body: String = "",
    val tags: List<String> = emptyList(),
)

// `ToggleSavedResponse` ({ isSaved }) lives in the centralized Responses.kt.
