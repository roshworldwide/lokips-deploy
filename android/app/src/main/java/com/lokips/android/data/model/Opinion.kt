package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors `backend/src/routes/opinions.routes.ts`. An [LTopic] is public (its
 * creator is shown and it lists on their profile); an [Opinion] is anonymous —
 * the author is only ever their [Opinion.opinionId] pseudonym.
 */
@Serializable
data class LTopic(
    val id: String,
    val title: String,
    val body: String? = null,
    val createdAt: Long,
    val opinionsCount: Int = 0,
    val creator: LTopicCreator,
)

@Serializable
data class LTopicCreator(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    val isVerified: Boolean = false,
)

@Serializable
data class Opinion(
    val id: String,
    val topicId: String,
    val body: String,
    val createdAt: Long,
    val opinionId: String,
    val isMine: Boolean = false,
    /** Present on "My opinions" rows only. */
    val topic: OpinionTopicRef? = null,
)

@Serializable
data class OpinionTopicRef(val id: String, val title: String)

@Serializable
data class LTopicListEnvelope(val topics: List<LTopic>, val nextCursor: String? = null)

@Serializable
data class LTopicEnvelope(val topic: LTopic)

@Serializable
data class LTopicDetailEnvelope(val topic: LTopic, val opinions: List<Opinion>, val nextCursor: String? = null)

@Serializable
data class OpinionEnvelope(val opinion: Opinion)

@Serializable
data class MyOpinionsEnvelope(val opinionId: String, val opinions: List<Opinion>, val nextCursor: String? = null)

@Serializable
data class CreateLTopicPayload(val title: String, val body: String? = null)

@Serializable
data class CreateOpinionPayload(val body: String)

@Serializable
data class ReportOpinionPayload(val reason: String)
