package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.FollowResponse
import com.lokips.android.data.model.User
import com.lokips.android.data.remote.LokipsApi
import com.lokips.android.store.ProfileCache
import com.lokips.android.store.SessionManager
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/follows/` + `/users/:id/{followers,following}` — port of iOS `FollowService`. */
@Singleton
class FollowRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
    private val sessionManager: SessionManager,
    private val profileCache: ProfileCache,
) {
    /**
     * Follow a user. A private account answers `isFollowing = false,
     * pending = true` — a request, not a follow — and the response's
     * `followers` is the target's count after the call.
     *
     * Every success is recorded in the session's `followingList` and the
     * profile cache before it returns (Blank 67, B7): those two are what the
     * NEXT screen reads, and no call site updating them is how a refreshed
     * profile came back saying "Follow" with a doubled count.
     */
    suspend fun follow(userId: String): FollowResponse =
        apiCall(json) { api.follow(userId) }.also { record(userId, it) }

    /** Unfollow — or withdraw a pending request to a private account. */
    suspend fun unfollow(userId: String): FollowResponse =
        apiCall(json) { api.unfollow(userId) }.also { record(userId, it) }

    private fun record(userId: String, result: FollowResponse) {
        sessionManager.setFollowing(userId, result.isFollowing)
        profileCache.applyFollow(userId, result.isFollowing, result.pending, result.followers)
    }

    /** Remove [userId] from MY followers (the mirror of unfollow). */
    suspend fun removeFollower(userId: String): Boolean =
        apiCall(json) { api.removeFollower(userId).ok }

    suspend fun followers(userId: String): List<User> =
        apiCall(json) { api.followers(userId).users }

    suspend fun following(userId: String): List<User> =
        apiCall(json) { api.following(userId).users }

    /** People who've requested to follow the signed-in user (private account). */
    suspend fun pendingRequests(): List<User> =
        apiCall(json) { api.pendingFollowRequests().requests }

    suspend fun acceptRequest(userId: String) {
        apiCall(json) { api.acceptFollowRequest(userId) }
    }

    suspend fun declineRequest(userId: String) {
        apiCall(json) { api.declineFollowRequest(userId) }
    }
}
