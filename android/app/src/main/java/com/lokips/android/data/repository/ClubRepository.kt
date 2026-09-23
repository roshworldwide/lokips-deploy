package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubAnnouncement
import com.lokips.android.data.model.ClubAnnouncementPayload
import com.lokips.android.data.model.ClubAvailability
import com.lokips.android.data.model.ClubBanPayload
import com.lokips.android.data.model.ClubMember
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.model.ClubMutePayload
import com.lokips.android.data.model.ClubReport
import com.lokips.android.data.model.ClubTransferPayload
import com.lokips.android.data.model.CreateClubPayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ReportBody
import com.lokips.android.data.model.ResolveClubReportPayload
import com.lokips.android.data.model.UpdateClubPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/clubs/` — port of iOS `ClubService`. */
@Singleton
class ClubRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun list(category: String? = null, query: String? = null, limit: Int = 50): List<Club> =
        apiCall(json) {
            api.listClubs(
                category = category?.takeIf { it.isNotEmpty() },
                query = query?.takeIf { it.isNotEmpty() },
                limit = limit,
            ).clubs
        }

    /** Clubs a user belongs to (web Profile "Clubs" tab). */
    suspend fun clubsByMember(userId: String): List<Club> =
        apiCall(json) { api.clubsByMember(userId).clubs }

    suspend fun create(payload: CreateClubPayload): Club =
        apiCall(json) { api.createClub(payload).club }

    /** Works with both id and slug. */
    suspend fun fetch(idOrSlug: String): Club =
        apiCall(json) { api.fetchClub(idOrSlug).club }

    suspend fun update(id: String, payload: UpdateClubPayload): Club =
        apiCall(json) { api.updateClub(id, payload).club }

    /** Returns 'active' on open clubs, 'pending' if the club needs approval. */
    suspend fun join(id: String): ClubMemberStatus =
        apiCall(json) { api.joinClub(id).status }

    suspend fun leave(id: String) {
        apiCall(json) { api.leaveClub(id) }
    }

    /** ACTIVE members only (the server filters `members`). */
    suspend fun members(id: String): List<ClubMember> =
        apiCall(json) { api.clubMembers(id).members }

    /**
     * Full `{ members, pending? }` envelope — `pending` carries the join
     * requests and is only present for an owner/admin viewer (admin panel).
     */
    suspend fun membersWithPending(id: String): com.lokips.android.data.model.ClubMemberListEnvelope =
        apiCall(json) { api.clubMembers(id) }

    /** Admin-only. */
    suspend fun approveMember(clubId: String, userId: String) {
        apiCall(json) { api.approveClubMember(clubId, userId) }
    }

    /** Admin-only: decline a pending join request (server marks it 'declined'). */
    suspend fun denyMember(clubId: String, userId: String) {
        apiCall(json) { api.denyClubMember(clubId, userId) }
    }

    /** Owner-only. */
    suspend fun promoteToAdmin(clubId: String, userId: String) {
        apiCall(json) { api.promoteClubMemberToAdmin(clubId, userId) }
    }

    /** Posts inside the club (up to 100; no cursor in v1). */
    suspend fun posts(id: String): List<Post> =
        apiCall(json) { api.clubPosts(id).posts }

    suspend fun reportPost(clubId: String, postId: String, reason: String? = null) {
        apiCall(json) { api.reportClubPost(clubId, postId, ReportBody(reason)) }
    }

    /** Live name check for the create form — `{ slug, available, suggestions }`. */
    suspend fun checkNameAvailability(name: String): ClubAvailability =
        apiCall(json) { api.clubNameAvailability(name) }

    // ── Moderation (owner/admin) ────────────────────────────────────────────

    /** Kick an active member. They may re-join — use [ban] to prevent that. */
    suspend fun removeMember(clubId: String, userId: String) {
        apiCall(json) { api.removeClubMember(clubId, userId) }
    }

    /** Ban: the row is kept at `status = 'banned'` so a re-join is refused. */
    suspend fun ban(clubId: String, userId: String, reason: String? = null) {
        apiCall(json) { api.banClubMember(clubId, userId, ClubBanPayload(reason)) }
    }

    suspend fun unban(clubId: String, userId: String) {
        apiCall(json) { api.unbanClubMember(clubId, userId) }
    }

    /** `minutes` omitted = indefinite; only [unmute] lifts that. */
    suspend fun mute(clubId: String, userId: String, minutes: Int? = null) {
        apiCall(json) { api.muteClubMember(clubId, userId, ClubMutePayload(minutes)) }
    }

    suspend fun unmute(clubId: String, userId: String) {
        apiCall(json) { api.unmuteClubMember(clubId, userId) }
    }

    /** Owner-only: demote an admin back to member. */
    suspend fun demoteAdmin(clubId: String, userId: String) {
        apiCall(json) { api.demoteClubAdmin(clubId, userId) }
    }

    /** Owner-only. The former owner stays on as an admin. */
    suspend fun transferOwnership(clubId: String, userId: String) {
        apiCall(json) { api.transferClubOwnership(clubId, ClubTransferPayload(userId)) }
    }

    /** Owner-only; the club's posts are soft-deleted with it. */
    suspend fun delete(clubId: String) {
        apiCall(json) { api.deleteClub(clubId) }
    }

    // ── Announcements ───────────────────────────────────────────────────────

    suspend fun announcements(clubId: String): List<ClubAnnouncement> =
        apiCall(json) { api.clubAnnouncements(clubId).announcements }

    suspend fun postAnnouncement(clubId: String, content: String): ClubAnnouncement =
        apiCall(json) { api.postClubAnnouncement(clubId, ClubAnnouncementPayload(content)).announcement }

    suspend fun deleteAnnouncement(clubId: String, announcementId: String) {
        apiCall(json) { api.deleteClubAnnouncement(clubId, announcementId) }
    }

    // ── Reports queue ───────────────────────────────────────────────────────

    /** [status] is `open` | `resolved` | `all`; grouped per reported post. */
    suspend fun reports(clubId: String, status: String = "open", limit: Int = 50): List<ClubReport> =
        apiCall(json) { api.clubReports(clubId, status, limit).reports }

    /** Closes every open report on [postId] at once. */
    suspend fun resolveReport(clubId: String, postId: String, action: String, reason: String? = null) {
        apiCall(json) { api.resolveClubReport(clubId, postId, ResolveClubReportPayload(action, reason)) }
    }
}
