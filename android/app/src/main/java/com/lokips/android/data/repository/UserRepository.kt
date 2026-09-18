package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ProfileVisit
import com.lokips.android.data.model.User
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class UserRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun byUsername(username: String): User =
        apiCall(json) {
            val env = api.userByUsername(username)
            env.user.copy(
                hasBlockedYou = env.user.hasBlockedYou || env.hasBlockedYou,
                isLocked = env.user.isLocked || env.isLocked,
            )
        }

    suspend fun search(q: String, limit: Int = 20): List<User> =
        apiCall(json) { api.searchUsers(q, limit).users }

    suspend fun suggested(
        limit: Int = 10,
        interests: List<String> = emptyList(),
        context: String? = null,
    ): List<User> = apiCall(json) {
        api.suggestedUsers(
            limit = limit,
            interests = interests.takeIf { it.isNotEmpty() }?.joinToString(","),
            context = context,
        ).users
    }

    suspend fun selfVerify(): User =
        apiCall(json) { api.selfVerify().user }

    suspend fun deleteAccount() {
        apiCall(json) { api.deleteAccount() }
    }

    suspend fun profileViews(userId: String): List<ProfileVisit> =
        apiCall(json) { api.profileViews(userId).views }
}
