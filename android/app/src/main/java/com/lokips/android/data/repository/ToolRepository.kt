package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.CollaborateBody
import com.lokips.android.data.model.CreateToolPayload
import com.lokips.android.data.model.MyCollaborations
import com.lokips.android.data.model.ReportBody
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.ToolComment
import com.lokips.android.data.model.ToolCommentBody
import com.lokips.android.data.model.ToolVersion
import com.lokips.android.data.model.UpdateToolPayload
import com.lokips.android.data.model.UploadVersionBody
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ToolRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    data class Page(
        val tools: List<Tool>,
        val nextCursor: String?,
        val correctedQuery: String? = null,
        val answer: com.lokips.android.data.model.SearchAnswer? = null,
        val aiInsight: com.lokips.android.data.model.AiInsightMeta? = null,
    )

    suspend fun list(
        query: String? = null,
        category: String? = null,
        ownerId: String? = null,
        limit: Int = 50,
    ): List<Tool> = listPage(query, category, ownerId, limit).tools

    suspend fun listPage(
        query: String? = null,
        category: String? = null,
        ownerId: String? = null,
        limit: Int = 50,
        cursor: String? = null,
    ): Page =
        apiCall(json) {
            val env = api.listTools(
                query = query?.takeIf { it.isNotEmpty() },
                category = category?.takeIf { it.isNotEmpty() },
                ownerId = ownerId?.takeIf { it.isNotEmpty() },
                limit = limit,
                cursor = cursor,
            )
            Page(env.tools, env.nextCursor, env.searchMeta?.correctedQuery, env.searchMeta?.answer, env.searchMeta?.aiInsight)
        }

    suspend fun savedByMe(): List<Tool> =
        apiCall(json) { api.savedTools().tools }

    suspend fun fetch(idOrSlug: String): Tool =
        apiCall(json) { api.fetchTool(idOrSlug).tool }

    suspend fun create(payload: CreateToolPayload): Tool =
        apiCall(json) { api.createTool(payload).tool }

    suspend fun update(id: String, payload: UpdateToolPayload): Tool =
        apiCall(json) { api.updateTool(id, payload).tool }

    suspend fun delete(id: String) {
        apiCall(json) { api.deleteTool(id) }
    }

    suspend fun like(id: String) {
        apiCall(json) { api.likeTool(id) }
    }

    suspend fun unlike(id: String) {
        apiCall(json) { api.unlikeTool(id) }
    }

    suspend fun save(id: String) {
        apiCall(json) { api.saveTool(id) }
    }

    suspend fun unsave(id: String) {
        apiCall(json) { api.unsaveTool(id) }
    }

    suspend fun recordView(id: String): Int =
        apiCall(json) { api.recordToolView(id).viewsCount }

    suspend fun collaborators(id: String): List<com.lokips.android.data.model.ToolCollaboratorPublic> =
        apiCall(json) { api.toolCollaborators(id).collaborators }

    suspend fun report(id: String, reason: String) {
        apiCall(json) { api.reportTool(id, ReportBody(reason)) }
    }

    suspend fun comments(id: String): List<ToolComment> =
        apiCall(json) { api.toolComments(id).comments }

    suspend fun postComment(toolId: String, content: String): String =
        apiCall(json) { api.postToolComment(toolId, ToolCommentBody(content)).id }

    suspend fun requestCollaboration(toolId: String, message: String? = null): String =
        apiCall(json) { api.requestToolCollaboration(toolId, CollaborateBody(message)).requestId }

    suspend fun acceptCollaboration(toolId: String, requestId: String) {
        apiCall(json) { api.acceptToolCollaboration(toolId, requestId) }
    }

    suspend fun rejectCollaboration(toolId: String, requestId: String) {
        apiCall(json) { api.rejectToolCollaboration(toolId, requestId) }
    }

    suspend fun myCollaborations(): MyCollaborations =
        apiCall(json) { api.myToolCollaborations() }

    suspend fun versions(toolId: String): List<ToolVersion> =
        apiCall(json) { api.toolVersions(toolId).versions }

    suspend fun uploadVersion(
        toolId: String,
        version: String,
        notes: String?,
        fileUrl: String?,
    ): ToolVersion =
        apiCall(json) {
            api.uploadToolVersion(toolId, UploadVersionBody(version, notes, fileUrl)).version
        }

    suspend fun approveVersion(toolId: String, versionId: String) {
        apiCall(json) { api.approveToolVersion(toolId, versionId) }
    }

    suspend fun rejectVersion(toolId: String, versionId: String) {
        apiCall(json) { api.rejectToolVersion(toolId, versionId) }
    }
}
