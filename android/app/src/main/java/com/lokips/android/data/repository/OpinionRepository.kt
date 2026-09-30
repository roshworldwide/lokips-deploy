package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateLTopicPayload
import com.lokips.android.data.model.CreateOpinionPayload
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.LTopicDetailEnvelope
import com.lokips.android.data.model.LTopicListEnvelope
import com.lokips.android.data.model.MyOpinionsEnvelope
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.ReportOpinionPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import retrofit2.HttpException
import retrofit2.Response
import javax.inject.Inject
import javax.inject.Singleton

/** `/opinions/` — L.Topics and anonymous opinions. */
@Singleton
class OpinionRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** All topics newest-first, or one creator's (the profile "L.Topics" tab). */
    suspend fun topics(userId: String? = null, cursor: String? = null): LTopicListEnvelope =
        apiCall(json) { api.listLTopics(userId = userId, cursor = cursor) }

    suspend fun create(title: String, body: String?): LTopic =
        apiCall(json) { api.createLTopic(CreateLTopicPayload(title, body?.takeIf { it.isNotBlank() })).topic }

    suspend fun topic(id: String, cursor: String? = null): LTopicDetailEnvelope =
        apiCall(json) { api.fetchLTopic(id, cursor) }

    suspend fun deleteTopic(id: String) {
        apiCall(json) { api.deleteLTopic(id).orThrow() }
    }

    suspend fun post(topicId: String, body: String): Opinion =
        apiCall(json) { api.postOpinion(topicId, CreateOpinionPayload(body)).opinion }

    suspend fun mine(cursor: String? = null): MyOpinionsEnvelope =
        apiCall(json) { api.myOpinions(cursor) }

    suspend fun delete(id: String) {
        apiCall(json) { api.deleteOpinion(id).orThrow() }
    }

    suspend fun report(id: String, reason: String) {
        apiCall(json) { api.reportOpinion(id, ReportOpinionPayload(reason)).orThrow() }
    }
}

/** `Response<Unit>` doesn't throw on 4xx/5xx — surface it so [apiCall] maps it to an ApiError. */
private fun Response<Unit>.orThrow() {
    if (!isSuccessful) throw HttpException(this)
}
