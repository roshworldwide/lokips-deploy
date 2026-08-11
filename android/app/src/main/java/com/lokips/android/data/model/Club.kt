package com.lokips.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Mirrors `decorateClub(row, …)` output from `backend/src/routes/clubs.routes.ts`.
 * The membership-aware fields (`isMember`, `memberRole`, `memberStatus`)
 * are populated by the backend when the requester is authenticated.
 */
@Serializable
data class Club(
    val id: String,
    val name: String,
    val slug: String,
    val description: String,
    val category: String? = null,
    val isPrivate: Boolean,
    val requiresApproval: Boolean,
    val avatar: String? = null,
    val banner: String? = null,
    val ownerId: String,
    val memberCount: Int,
    val createdAt: Long,
    val tags: List<String>,

    // Discovery metadata from decorateClub.
    val activityLevel: String? = null,
    val isVerified: Boolean = false,
    val adminIds: List<String> = emptyList(),

    // Viewer state — null when unauthenticated.
    // decorateClub sends `isJoined` (not isMember).
    @SerialName("isJoined") val isMember: Boolean? = null,
    val memberRole: ClubRole? = null,
    val memberStatus: ClubMemberStatus? = null,
)

@Serializable
data class ClubListEnvelope(
    val clubs: List<Club>,
)

@Serializable
data class ClubEnvelope(
    val club: Club,
)

@Serializable
data class CreateClubPayload(
    val name: String,
    val description: String = "",
    val category: String? = null,
    val isPrivate: Boolean = false,
    val requiresApproval: Boolean = false,
    val avatar: String? = null,
    val banner: String? = null,
    val tags: List<String> = emptyList(),
)

@Serializable
data class UpdateClubPayload(
    val name: String? = null,
    val description: String? = null,
    val category: String? = null,
    val isPrivate: Boolean? = null,
    val requiresApproval: Boolean? = null,
    val avatar: String? = null,
    val banner: String? = null,
    val tags: List<String>? = null,
)

/** Wraps a member row returned by `/clubs/:id/members`. */
@Serializable
data class ClubMember(
    val user: UserStub,
    val role: ClubRole,
    val status: ClubMemberStatus,
    val joinedAt: Long,
) {
    /** Identity derives from the nested user. */
    val id: String get() = user.id
}

/**
 * `GET /clubs/:id/members` → `{ members, pending? }`. `members` now contains
 * ONLY active members (server-filtered); `pending` is present only when the
 * viewer is the club owner/admin and holds the outstanding join requests.
 */
@Serializable
data class ClubMemberListEnvelope(
    val members: List<ClubMember>,
    val pending: List<ClubMember>? = null,
)

// Response from POST /clubs/:id/join (`{ status }`) lives in the centralized
// Responses.kt as `JoinClubResponse`.
