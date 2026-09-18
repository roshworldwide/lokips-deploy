package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class InnovationAuthor(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

@Serializable
data class InnovationIdea(
    val id: String,
    val title: String,
    val body: String,
    val tags: List<String>,
    val createdAt: Long,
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
