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

/** `/tools/` — port of iOS `ToolService` (web-network tools, collab, versions). */
@Singleton
class ToolRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Public listing; filters out unpublished unless `ownerId` is set. */
    suspend fun list(
        query: String? = null,
        category: String? = null,
        ownerId: String? = null,
        limit: Int = 50,
    ): List<Tool> =
        apiCall(json) {
            api.listTools(
                query = query?.takeIf { it.isNotEmpty() },
                category = category?.takeIf { it.isNotEmpty() },
                ownerId = ownerId?.takeIf { it.isNotEmpty() },
                limit = limit,
            ).tools
        }

    /** Viewer's saved tools (saved_at DESC; up to 200, no cursor in v1). */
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

    // Engagement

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

    suspend fun report(id: String, reason: String) {
        apiCall(json) { api.reportTool(id, ReportBody(reason)) }
    }

    // Comments

    suspend fun comments(id: String): List<ToolComment> =
        apiCall(json) { api.toolComments(id).comments }

    /** Returns the new comment id. */
    suspend fun postComment(toolId: String, content: String): String =
        apiCall(json) { api.postToolComment(toolId, ToolCommentBody(content)).id }

    // Collaboration

    /** Returns the new collaboration request id. */
    suspend fun requestCollaboration(toolId: String, message: String? = null): String =
        apiCall(json) { api.requestToolCollaboration(toolId, CollaborateBody(message)).requestId }

    suspend fun acceptCollaboration(toolId: String, requestId: String) {
        apiCall(json) { api.acceptToolCollaboration(toolId, requestId) }
    }

    suspend fun rejectCollaboration(toolId: String, requestId: String) {
        apiCall(json) { api.rejectToolCollaboration(toolId, requestId) }
    }

    // Collaboration management + versions (web ManageProjects)

    suspend fun myCollaborations(): MyCollaborations =
        apiCall(json) { api.myToolCollaborations() }

    /** Owner sees all versions; a collaborator sees only theirs. */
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
