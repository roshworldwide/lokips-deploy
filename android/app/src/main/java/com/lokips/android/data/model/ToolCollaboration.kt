package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class CollabUser(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

@Serializable
data class IncomingCollabRequest(
    val requestId: String,
    val toolId: String,
    val toolName: String,
    val message: String? = null,
    val createdAt: Long,
    val requester: CollabUser,
) {
    val id: String get() = requestId
}

@Serializable
data class ToolCollaborator(
    val requestId: String,
    val userId: String,
    val userName: String,
    val userHandle: String,
    val userAvatar: String? = null,
) {
    val id: String get() = requestId
}

@Serializable
data class ToolVersion(
    val id: String,
    val toolId: String,
    val uploaderId: String,
    val version: String,
    val notes: String? = null,
    val fileUrl: String? = null,
    val status: String,
    val createdAt: Long,
    val respondedAt: Long? = null,
    val uploaderName: String? = null,
    val uploaderHandle: String? = null,
    val uploaderAvatar: String? = null,
)

@Serializable
data class MyCollaborations(
    val incoming: List<IncomingCollabRequest>,
    val collaborating: List<Tool>,
    val collaboratorsByTool: Map<String, List<ToolCollaborator>>,
)

@Serializable
data class ToolVersionsEnvelope(
    val versions: List<ToolVersion>,
)

@Serializable
data class ToolVersionEnvelope(
    val version: ToolVersion,
)

@Serializable
data class ToolCollaboratorPublic(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    val acceptedAt: Long = 0L,
)

@Serializable
data class ToolCollaboratorsEnvelope(
    val collaborators: List<ToolCollaboratorPublic> = emptyList(),
)

@Serializable
data class ToolViewResponse(val ok: Boolean = true, val viewsCount: Int = 0)
