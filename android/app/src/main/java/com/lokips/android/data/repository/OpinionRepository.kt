package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateLTopicPayload
import com.lokips.android.data.model.CreateOpinionPayload
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.LTopicDetailEnvelope
import com.lokips.android.data.model.LTopicListEnvelope
import com.lokips.android.data.model.MyOpinionsEnvelope
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionSavePayload
import com.lokips.android.data.model.OpinionViews
import com.lokips.android.data.model.OpinionViewsPayload
import com.lokips.android.data.model.OpinionVotePayload
import com.lokips.android.data.model.ReportOpinionPayload
import com.lokips.android.data.model.SavedOpinionsEnvelope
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

    suspend fun slugAvailable(slug: String): Boolean =
        apiCall(json) { api.ltopicSlugAvailable(slug).available }

    suspend fun create(slug: String, description: String, logo: String?): LTopic =
        apiCall(json) { api.createLTopic(CreateLTopicPayload(slug, description, logo)).topic }

    suspend fun topic(idOrSlug: String, cursor: String? = null, focus: String? = null): LTopicDetailEnvelope =
        apiCall(json) { api.fetchLTopic(idOrSlug, cursor, focus) }

    /** The creator deleting their topic, and every opinion in it. */
    suspend fun deleteTopic(id: String) {
        apiCall(json) { api.deleteLTopic(id).orThrow() }
    }

    suspend fun saveTopic(id: String, saved: Boolean) {
        apiCall(json) { api.saveLTopic(id, OpinionSavePayload(saved)).orThrow() }
    }

    suspend fun post(topicId: String, text: String, avatarSeed: String): Opinion =
        apiCall(json) { api.postOpinion(topicId, CreateOpinionPayload(text, avatarSeed)).opinion }

    suspend fun mine(cursor: String? = null): MyOpinionsEnvelope =
        apiCall(json) { api.myOpinions(cursor) }

    /** Saved L.Topics and saved opinions (the Saved page's Opinions tab). */
    suspend fun saved(): SavedOpinionsEnvelope =
        apiCall(json) { api.savedOpinions() }

    suspend fun recordViews(topicIds: List<String>, opinionIds: List<String>): OpinionViews =
        apiCall(json) { api.recordOpinionViews(OpinionViewsPayload(topicIds, opinionIds)) }

    /** [dir]: "up", "down", or null to clear. */
    suspend fun vote(id: String, dir: String?): Opinion =
        apiCall(json) { api.voteOpinion(id, OpinionVotePayload(dir)).opinion }

    suspend fun save(id: String, saved: Boolean) {
        apiCall(json) { api.saveOpinion(id, OpinionSavePayload(saved)).orThrow() }
    }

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
