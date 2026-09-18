package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.User
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class FollowRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun follow(userId: String): Boolean =
        apiCall(json) { api.follow(userId).isFollowing }

    suspend fun unfollow(userId: String): Boolean =
        apiCall(json) { api.unfollow(userId).isFollowing }

    suspend fun removeFollower(userId: String): Boolean =
        apiCall(json) { api.removeFollower(userId).ok }

    suspend fun followers(userId: String): List<User> =
        apiCall(json) { api.followers(userId).users }

    suspend fun following(userId: String): List<User> =
        apiCall(json) { api.following(userId).users }

    suspend fun pendingRequests(): List<User> =
        apiCall(json) { api.pendingFollowRequests().requests }

    suspend fun acceptRequest(userId: String) {
        apiCall(json) { api.acceptFollowRequest(userId) }
    }

    suspend fun declineRequest(userId: String) {
        apiCall(json) { api.declineFollowRequest(userId) }
    }
}
