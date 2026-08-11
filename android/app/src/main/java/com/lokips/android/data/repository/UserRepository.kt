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
    /**
     * Lookup by username — the identifier used in routes everywhere (never raw id).
     *
     * A withheld profile (that account blocked the viewer, or it's private and
     * the viewer doesn't follow it) comes back trimmed to id/username/name with
     * the gate flag repeated at the envelope level; fold it onto the user so
     * callers only check `user.hasBlockedYou` / `user.isLocked`.
     */
    suspend fun byUsername(username: String): User =
        apiCall(json) {
            val env = api.userByUsername(username)
            env.user.copy(
                hasBlockedYou = env.user.hasBlockedYou || env.hasBlockedYou,
                isLocked = env.user.isLocked || env.isLocked,
            )
        }

    /** Quick-search the user table (mention picker, search dropdown, suggestions). */
    suspend fun search(q: String, limit: Int = 20): List<User> =
        apiCall(json) { api.searchUsers(q, limit).users }

    /**
     * Who to follow — real recommendations with a popular/random fallback, so
     * the panel is never empty while data is still being built. Onboarding used
     * to fake this with `search("a")`, which just matched any name containing
     * an "a" (client 2026-08-10).
     */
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
