package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ProfileVisit
import com.lokips.android.data.model.User
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/users/` (profile lookups + account) — port of iOS `UserService`. */
@Singleton
class UserRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Lookup by username — the identifier used in routes everywhere (never raw id). */
    suspend fun byUsername(username: String): User =
        apiCall(json) { api.userByUsername(username).user }

    /** Quick-search the user table (mention picker, search dropdown, suggestions). */
    suspend fun search(q: String, limit: Int = 20): List<User> =
        apiCall(json) { api.searchUsers(q, limit).users }

    /** Self-verify (mock on the backend) — returns the user with isVerified=true. */
    suspend fun selfVerify(): User =
        apiCall(json) { api.selfVerify().user }

    /** Permanently delete the signed-in account; the caller must then sign out. */
    suspend fun deleteAccount() {
        apiCall(json) { api.deleteAccount() }
    }

    /** Recent profile visitors — only the profile owner may see this. */
    suspend fun profileViews(userId: String): List<ProfileVisit> =
        apiCall(json) { api.profileViews(userId).views }
}
