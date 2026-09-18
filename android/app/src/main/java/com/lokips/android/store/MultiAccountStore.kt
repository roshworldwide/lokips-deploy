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

@Serializable
data class SavedAccount(
    val id: String,
    val token: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

@Singleton
class MultiAccountStore @Inject constructor(
    @ApplicationContext context: Context,
    private val json: Json,
) {
    private val prefs = context.getSharedPreferences("lokips_accounts", Context.MODE_PRIVATE)
    private val serializer = ListSerializer(SavedAccount.serializer())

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

    fun upsert(token: String, user: User) {
        val list = buildList {
            add(SavedAccount(user.id, token, user.name, user.username, user.avatar))
            addAll(accounts.filter { it.id != user.id })
        }
        write(list)
    }

    fun remove(id: String) = write(accounts.filter { it.id != id })

    fun removeByToken(token: String) = write(accounts.filter { it.token != token })

    fun token(id: String): String? = accounts.firstOrNull { it.id == id }?.token

    fun isSessionLive(token: String?): Boolean {
        val exp = expiryMs(token ?: return false) ?: return false
        return exp - CLOCK_SKEW_MS > System.currentTimeMillis()
    }

    fun hasLiveSession(userId: String?): Boolean {
        if (userId == null) return false
        return accounts.any { it.id == userId && isSessionLive(it.token) }
    }

    private fun isKnownExpired(token: String): Boolean {
        val exp = expiryMs(token) ?: return false
        return exp - CLOCK_SKEW_MS <= System.currentTimeMillis()
    }

    private fun expiryMs(token: String): Long? = runCatching {
        val payload = token.split(".").getOrNull(1) ?: return null
        val bytes = Base64.decode(payload, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        val exp = json.parseToJsonElement(String(bytes, Charsets.UTF_8))
            .jsonObject["exp"]?.jsonPrimitive?.longOrNull ?: return null
        exp * 1000
    }.getOrNull()

    private companion object {
        const val KEY = "accounts"

        const val CLOCK_SKEW_MS = 60_000L
    }
}
