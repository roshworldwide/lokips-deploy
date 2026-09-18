package com.lokips.android.store

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Serializable
data class BlockedAccount(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

@Singleton
class AccountBlockStore @Inject constructor(
    @ApplicationContext context: Context,
    private val json: Json,
) {
    private val prefs = context.getSharedPreferences("lokips_block", Context.MODE_PRIVATE)
    private val serializer = ListSerializer(BlockedAccount.serializer())

    val blocked: List<BlockedAccount> get() = read(KEY_BLOCKED)
    val muted: List<BlockedAccount> get() = read(KEY_MUTED)

    fun block(account: BlockedAccount) = upsert(account, KEY_BLOCKED)

    fun replaceBlocked(accounts: List<BlockedAccount>) = write(accounts, KEY_BLOCKED)

    fun replaceMuted(accounts: List<BlockedAccount>) = write(accounts, KEY_MUTED)
    fun unblock(id: String) = remove(id, KEY_BLOCKED)
    fun mute(account: BlockedAccount) = upsert(account, KEY_MUTED)
    fun unmute(id: String) = remove(id, KEY_MUTED)

    fun isHidden(userId: String): Boolean =
        blocked.any { it.id == userId } || muted.any { it.id == userId }

    private fun read(key: String): List<BlockedAccount> =
        prefs.getString(key, null)
            ?.let { runCatching { json.decodeFromString(serializer, it) }.getOrNull() }
            ?: emptyList()

    private fun write(list: List<BlockedAccount>, key: String) {
        prefs.edit().putString(key, json.encodeToString(serializer, list)).apply()
    }

    private fun upsert(account: BlockedAccount, key: String) {
        write(buildList { add(account); addAll(read(key).filter { it.id != account.id }) }, key)
    }

    private fun remove(id: String, key: String) = write(read(key).filter { it.id != id }, key)

    private companion object {
        const val KEY_BLOCKED = "blocked"
        const val KEY_MUTED = "muted"
    }
}
