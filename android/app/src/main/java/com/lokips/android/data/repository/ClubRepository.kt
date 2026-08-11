package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.ClubMember
import com.lokips.android.data.model.ClubMemberStatus
import com.lokips.android.data.model.CreateClubPayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.ReportBody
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
}
