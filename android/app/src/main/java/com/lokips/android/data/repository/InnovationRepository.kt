package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CreateInnovationIdeaPayload
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/innovation/ideas*` — port of iOS `InnovationService`. */
@Singleton
class InnovationRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun list(query: String? = null, limit: Int = 50): List<InnovationIdea> =
        apiCall(json) {
            api.listInnovationIdeas(query?.takeIf { it.isNotEmpty() }, limit).ideas
        }

    suspend fun create(payload: CreateInnovationIdeaPayload): InnovationIdea =
        apiCall(json) { api.createInnovationIdea(payload).idea }

    /** Toggle save — returns the resulting `isSaved` state. */
    suspend fun toggleSaved(id: String): Boolean =
        apiCall(json) { api.toggleInnovationIdeaSaved(id).isSaved }
}
