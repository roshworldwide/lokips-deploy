package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors `backend/src/routes/opinions.routes.ts`. An [LTopic] (`L.<slug>`)
 * is public — its creator's handle is shown and it lists on their profile;
 * only the creator can delete it. An [Opinion] is anonymous: the author is only ever their
 * [Opinion.authorOpinionId] pseudonym; [Opinion.myVote] / [Opinion.isSaved] /
 * [Opinion.isMine] are the VIEWER's own state.
 */
@Serializable
data class LTopic(
    val id: String,
    val slug: String,
    /** `L.<slug>` */
    val name: String,
    val description: String,
    /** A small `data:image/...;base64,` URL, or null for the gradient letter mark. */
    val logo: String? = null,
    val createdAt: Long,
    val opinionCount: Int = 0,
    val views: Int = 0,
    val creatorHandle: String = "",
    val isSaved: Boolean = false,
    /** The viewer created it, so may delete it. Topics are attributed, so this is safe; older servers omit it. */
    val isMine: Boolean = false,
)

@Serializable
data class Opinion(
    val id: String,
    val topicId: String,
    val authorOpinionId: String,
    val text: String,
    val avatarSeed: String,
    val upvotes: Int = 0,
    val downvotes: Int = 0,
    val views: Int = 0,
    val createdAt: Long,
    /** "up", "down" or null. */
    val myVote: String? = null,
    val isSaved: Boolean = false,
    val isMine: Boolean = false,
    /** Present on "My Opinions" and Saved rows only. */
    val topic: OpinionTopicRef? = null,
) {
    /** The API's `score` (the thread's sort key), derived so an optimistic vote keeps it in step. */
    val score: Int get() = upvotes - downvotes
}

@Serializable
data class OpinionTopicRef(val id: String, val slug: String, val name: String, val description: String)

@Serializable
data class LTopicListEnvelope(val topics: List<LTopic>, val nextCursor: String? = null)

@Serializable
data class LTopicEnvelope(val topic: LTopic)

@Serializable
data class LTopicDetailEnvelope(
    val topic: LTopic,
    val opinions: List<Opinion>,
    val nextCursor: String? = null,
    val focus: Opinion? = null,
)

@Serializable
data class OpinionEnvelope(val opinion: Opinion)

@Serializable
data class MyOpinionsEnvelope(
    val opinionId: String,
    val handle: String,
    val opinions: List<Opinion>,
    val nextCursor: String? = null,
)

/** `GET /opinions/saved` — the Saved page's Opinions tab, newest save first. Opinions carry [Opinion.topic]. */
@Serializable
data class SavedOpinionsEnvelope(val topics: List<LTopic> = emptyList(), val opinions: List<Opinion> = emptyList())

@Serializable
data class SlugAvailability(val available: Boolean, val valid: Boolean)

@Serializable
data class OpinionViews(val topics: Map<String, Int> = emptyMap(), val opinions: Map<String, Int> = emptyMap())

@Serializable
data class CreateLTopicPayload(val slug: String, val description: String, val logo: String? = null)

@Serializable
data class CreateOpinionPayload(val text: String, val avatarSeed: String)

@Serializable
data class OpinionVotePayload(val dir: String?)

@Serializable
data class OpinionSavePayload(val saved: Boolean)

@Serializable
data class OpinionViewsPayload(val topicIds: List<String>, val opinionIds: List<String>)

@Serializable
data class ReportOpinionPayload(val reason: String)
