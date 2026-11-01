package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/** A mini user embedded in collaboration payloads. */
@Serializable
data class CollabUser(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    /** Badges after the name (item 6). Absent on older servers: no badge. */
    val isVerified: Boolean = false,
    val plan: SubscriptionTier = SubscriptionTier.FREE,
)

/**
 * An incoming collaboration request on a tool the viewer owns (web ManageProjects
 * "Collaboration Requests" tab).
 */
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

/** An accepted collaborator on one of the viewer's tools. */
@Serializable
data class ToolCollaborator(
    val requestId: String,
    val userId: String,
    val userName: String,
    val userHandle: String,
    val userAvatar: String? = null,
    val userIsVerified: Boolean = false,
    val userPlan: SubscriptionTier = SubscriptionTier.FREE,
) {
    val id: String get() = requestId
}

/**
 * A submitted tool version (web "Version Updates"). Owner sees all; a
 * collaborator sees only their own uploads.
 */
@Serializable
data class ToolVersion(
    val id: String,
    val toolId: String,
    val uploaderId: String,
    val version: String,
    val notes: String? = null,
    val fileUrl: String? = null,
    val status: String,      // pending | approved | rejected
    val createdAt: Long,
    val respondedAt: Long? = null,
    val uploaderName: String? = null,
    val uploaderHandle: String? = null,
    val uploaderAvatar: String? = null,
    val uploaderIsVerified: Boolean = false,
    val uploaderPlan: SubscriptionTier = SubscriptionTier.FREE,
)

/** GET /tools/collaborations/me. */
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

/**
 * A publicly-listed accepted collaborator (`GET /tools/:id/collaborators`).
 * Distinct from [ToolCollaborator], which is the owner's request-centric view.
 */
@Serializable
data class ToolCollaboratorPublic(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    val isVerified: Boolean = false,
    val plan: SubscriptionTier = SubscriptionTier.FREE,
    val acceptedAt: Long = 0L,
)

@Serializable
data class ToolCollaboratorsEnvelope(
    val collaborators: List<ToolCollaboratorPublic> = emptyList(),
)

/** `POST /tools/:id/view` → the tool's fresh view count. */
@Serializable
data class ToolViewResponse(val ok: Boolean = true, val viewsCount: Int = 0)

/**
 * Body for `POST /tools/:id/collaborate/invite` — the owner inviting someone,
 * the mirror image of `POST /tools/:id/collaborate` (someone asking to join).
 * Either [userId] or [username] identifies the invitee; the server accepts a
 * handle with or without its leading `@`.
 */
@Serializable
data class InviteCollaboratorPayload(
    val userId: String? = null,
    val username: String? = null,
    val message: String? = null,
)

@Serializable
data class InviteCollaboratorResponse(
    val requestId: String,
    val status: String,
    val invitedUserId: String,
)
