package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.User
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/follows/` + `/users/:id/{followers,following}` — port of iOS `FollowService`. */
@Singleton
class FollowRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Follow a user; returns the resulting `isFollowing` state. */
    suspend fun follow(userId: String): Boolean =
        apiCall(json) { api.follow(userId).isFollowing }

    suspend fun unfollow(userId: String): Boolean =
        apiCall(json) { api.unfollow(userId).isFollowing }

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
