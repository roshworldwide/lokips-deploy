package com.lokips.android.store

import android.content.Context
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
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
    /** Last-known badges for the switcher; refreshed whenever this account is the active one. */
    val isVerified: Boolean = false,
    val tier: SubscriptionTier = SubscriptionTier.FREE,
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

    val accounts: List<SavedAccount>
        get() = prefs.getString(KEY, null)
            ?.let { runCatching { json.decodeFromString(serializer, it) }.getOrNull() }
            ?: emptyList()

    private fun write(list: List<SavedAccount>) {
        prefs.edit().putString(KEY, json.encodeToString(serializer, list)).apply()
    }

    /** Add or refresh an account, floating it to the top (most recent first). */
    fun upsert(token: String, user: User) {
        val list = buildList {
            add(SavedAccount(user.id, token, user.name, user.username, user.avatar, user.isVerified, user.subscriptionTier))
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

    private companion object {
        const val KEY = "accounts"
    }
}
