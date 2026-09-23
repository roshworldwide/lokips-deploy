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

    /** The Rules tab's free text. Server-owned since migration 028. */
    val rules: String = "",

    // Viewer state — null when unauthenticated.
    // decorateClub sends `isJoined` (not isMember).
    @SerialName("isJoined") val isMember: Boolean? = null,
    val memberRole: ClubRole? = null,
    val memberStatus: ClubMemberStatus? = null,

    /**
     * The VIEWER's own moderation state. `mutedUntil == 0L` means indefinite;
     * anything else is an epoch-millis expiry. The composer keys off [isMuted]
     * rather than recomputing the expiry, because the server already has.
     */
    val isMuted: Boolean = false,
    val mutedUntil: Long? = null,
    val isBanned: Boolean = false,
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
    val rules: String = "",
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
    val rules: String? = null,
    val tags: List<String>? = null,
)

/** Wraps a member row returned by `/clubs/:id/members`. */
@Serializable
data class ClubMember(
    val user: UserStub,
    val role: ClubRole,
    val status: ClubMemberStatus,
    val joinedAt: Long,
    /**
     * Moderation state, so the admin list can render "Muted"/"Unmute" rather
     * than a mute button that lies about what it will do.
     */
    val isMuted: Boolean = false,
    val mutedUntil: Long? = null,
    val bannedAt: Long? = null,
) {
    /** Identity derives from the nested user. */
    val id: String get() = user.id
}

/**
 * `GET /clubs/:id/members` → `{ members, pending?, banned? }`. `members`
 * contains ONLY active members (server-filtered); `pending` and `banned` are
 * present only when the viewer is the club owner/admin. Without `banned` there
 * is no way to unban anyone — a banned member simply vanishes from every
 * admin surface.
 */
@Serializable
data class ClubMemberListEnvelope(
    val members: List<ClubMember>,
    val pending: List<ClubMember>? = null,
    val banned: List<ClubMember>? = null,
)

// ── Moderation payloads ─────────────────────────────────────────────────────

@Serializable
data class ClubBanPayload(val reason: String? = null)

/** `minutes` omitted = indefinite; only an explicit unmute lifts it. */
@Serializable
data class ClubMutePayload(val minutes: Int? = null)

@Serializable
data class ClubTransferPayload(val userId: String)

@Serializable
data class ClubAnnouncementPayload(val content: String)

/**
 * `POST /clubs/:id/reports/:postId/resolve`. Resolving acts on the POST, not on
 * one reporter's row, so every open report on it closes at once.
 */
@Serializable
data class ResolveClubReportPayload(
    val action: String,
    val reason: String? = null,
) {
    companion object {
        const val DISMISS = "dismiss"
        const val DELETE_POST = "delete_post"
        const val BAN_AUTHOR = "ban_author"
    }
}

// ── Announcements ───────────────────────────────────────────────────────────

@Serializable
data class ClubAnnouncement(
    val id: String,
    val content: String,
    val createdAt: Long,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String? = null,
)

@Serializable
data class ClubAnnouncementListEnvelope(val announcements: List<ClubAnnouncement>)

@Serializable
data class ClubAnnouncementEnvelope(val announcement: ClubAnnouncement)

// ── Reports queue ───────────────────────────────────────────────────────────

/**
 * One item per reported POST, not per report row — five people reporting the
 * same post is one card with `reportCount: 5`.
 */
@Serializable
data class ClubReport(
    val id: String,
    val postId: String,
    val post: Post? = null,
    val reportCount: Int,
    val reasons: List<String> = emptyList(),
    val status: String,
    val createdAt: Long,
)

@Serializable
data class ClubReportListEnvelope(val reports: List<ClubReport>)

/** `GET /clubs/availability?name=` — live "is this name free". */
@Serializable
data class ClubAvailability(
    val slug: String,
    val available: Boolean,
    val suggestions: List<String> = emptyList(),
)

// Response from POST /clubs/:id/join (`{ status }`) lives in the centralized
// Responses.kt as `JoinClubResponse`.
