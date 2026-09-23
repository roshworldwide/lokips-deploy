package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AccountLifecycleActionPayload
import com.lokips.android.data.model.AccountStatus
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

    /**
     * Temporarily hide the signed-in account. Profile/posts/tools are hidden but
     * preserved; signing back in with the same password restores everything. The
     * caller must sign out after this succeeds.
     */
    suspend fun deactivateAccount(password: String, reason: String, reasonOtherText: String?): User =
        apiCall(json) {
            api.deactivateAccount(AccountLifecycleActionPayload(password, reason, reasonOtherText)).user
        }

    /**
     * Schedule the signed-in account for permanent deletion after a 31-day grace
     * period (during which it behaves as deactivated). The caller must sign out
     * after this succeeds. Returns the epoch-ms deletion date for the confirmation
     * screen.
     */
    suspend fun scheduleAccountDeletion(password: String, reason: String, reasonOtherText: String?): Long =
        apiCall(json) {
            api.scheduleAccountDeletion(AccountLifecycleActionPayload(password, reason, reasonOtherText)).deletionScheduledAt
        }

    /** Restore a deactivated/pending_deletion account to active — called from the post-login gate. */
    suspend fun reactivateAccount(): User =
        apiCall(json) { api.reactivateAccount().user }

    /** Cancel a scheduled permanent deletion, restoring the account to active. */
    suspend fun cancelAccountDeletion(): User =
        apiCall(json) { api.cancelAccountDeletion().user }

    /**
     * Lifecycle state on its own, including how many days are left before a
     * scheduled deletion becomes permanent — the transitions above return the
     * user, but the deadline was not readable anywhere until this endpoint.
     */
    suspend fun accountStatus(): AccountStatus =
        apiCall(json) { api.accountStatus() }

    /** Recent profile visitors — only the profile owner may see this. */
    suspend fun profileViews(userId: String): List<ProfileVisit> =
        apiCall(json) { api.profileViews(userId).views }
}
