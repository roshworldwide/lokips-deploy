package com.lokips.android.store

import android.content.Context
import android.util.Base64
import com.lokips.android.data.model.User
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import javax.inject.Inject
import javax.inject.Singleton

/** One remembered on-device account — port of iOS `SavedAccount`. */
@Serializable
data class SavedAccount(
    val id: String,
    val token: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

/**
 * Local multi-account list — port of iOS `MultiAccountStore` (web parity:
 * `lokips_accounts`). No server registry; switching just swaps the active JWT
 * and re-bootstraps. Persisted as JSON in SharedPreferences.
 */
@Singleton
class MultiAccountStore @Inject constructor(
    @ApplicationContext context: Context,
    private val json: Json,
) {
    private val prefs = context.getSharedPreferences("lokips_accounts", Context.MODE_PRIVATE)
    private val serializer = ListSerializer(SavedAccount.serializer())

    /**
     * Remembered accounts, minus any whose token has expired.
     *
     * An expired JWT can never be revived, so its row is not a session any
     * more — dropping it here is what stops "already logged in on this device"
     * from blocking the owner after the ~12-14 day auto-logout. A token we
     * cannot read is KEPT (we can't prove it is dead) but never counts as
     * live, so it can't lock anyone out either.
     */
    val accounts: List<SavedAccount>
        get() {
            val stored = storedAccounts
            val live = stored.filterNot { isKnownExpired(it.token) }
            if (live.size != stored.size) write(live)
            return live
        }

    private val storedAccounts: List<SavedAccount>
        get() = prefs.getString(KEY, null)
            ?.let { runCatching { json.decodeFromString(serializer, it) }.getOrNull() }
            ?: emptyList()

    private fun write(list: List<SavedAccount>) {
        prefs.edit().putString(KEY, json.encodeToString(serializer, list)).apply()
    }

    /** Add or refresh an account, floating it to the top (most recent first). */
    fun upsert(token: String, user: User) {
        val list = buildList {
            add(SavedAccount(user.id, token, user.name, user.username, user.avatar))
            addAll(accounts.filter { it.id != user.id })
        }
        write(list)
    }

    fun remove(id: String) = write(accounts.filter { it.id != id })

    /**
     * Drop every row holding [token]. Used when a session is known to be dead
     * (server 401 / revoked): keeping the row would replay the dead JWT on every
     * later switch, yielding "session expired" forever until a fresh login.
     */
    fun removeByToken(token: String) = write(accounts.filter { it.token != token })

    fun token(id: String): String? = accounts.firstOrNull { it.id == id }?.token

    // ── Session liveness ─────────────────────────────────────────────────────

    /**
     * Is this token a LIVE session on this device?
     *
     * Only a readable, unexpired JWT counts. An expired one — the ~12-14 day
     * auto-logout — is a logged-OUT account, and so is a token we cannot read.
     * Callers use this instead of "is the account in the list?", which was the
     * bug: the row outlived the token, and "already logged in on this device"
     * then locked the owner out of their own account.
     */
    fun isSessionLive(token: String?): Boolean {
        val exp = expiryMs(token ?: return false) ?: return false
        return exp - CLOCK_SKEW_MS > System.currentTimeMillis()
    }

    /** True when [userId] has a stored session on this device that is still live. */
    fun hasLiveSession(userId: String?): Boolean {
        if (userId == null) return false
        return accounts.any { it.id == userId && isSessionLive(it.token) }
    }

    /** Known-dead: a JWT we can read whose expiry has passed. */
    private fun isKnownExpired(token: String): Boolean {
        val exp = expiryMs(token) ?: return false
        return exp - CLOCK_SKEW_MS <= System.currentTimeMillis()
    }

    /** `exp` (ms) from a JWT payload, or null when the token isn't a readable JWT. */
    private fun expiryMs(token: String): Long? = runCatching {
        val payload = token.split(".").getOrNull(1) ?: return null
        val bytes = Base64.decode(payload, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        val exp = json.parseToJsonElement(String(bytes, Charsets.UTF_8))
            .jsonObject["exp"]?.jsonPrimitive?.longOrNull ?: return null
        exp * 1000
    }.getOrNull()

    private companion object {
        const val KEY = "accounts"

        /**
         * A token this close to expiry counts as already dead. The bias is
         * deliberate: being wrong here must let someone sign in again, never
         * lock them out.
         */
        const val CLOCK_SKEW_MS = 60_000L
    }
}
