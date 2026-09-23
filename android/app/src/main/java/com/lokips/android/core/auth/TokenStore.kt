package com.lokips.android.core.auth

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Persists the Lokips JWT — the Android mirror of iOS `TokenStore` (Keychain).
 *
 * The concrete store is hidden behind this interface so the EncryptedShared-
 * Preferences dependency (currently an androidx alpha) can be swapped for a
 * Keystore/Tink-backed implementation later without touching callers.
 *
 * Reads/writes are synchronous (EncryptedSharedPreferences is backed by a
 * synchronous keystore-wrapped file), which lets the OkHttp [AuthInterceptor]
 * read the token without suspending.
 */
interface TokenStore {
    fun read(): String?
    fun write(token: String)
    fun clear()
}

@Singleton
class EncryptedTokenStore @Inject constructor(
    @ApplicationContext private val context: Context,
) : TokenStore {

    private val prefs by lazy {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        try {
            create(masterKey)
        } catch (e: Exception) {
            // A corrupted keyset (e.g. after a cloud-backup restore) makes the
            // file unreadable. Wipe and recreate rather than crash on launch.
            context.deleteSharedPreferences(FILE_NAME)
            create(masterKey)
        }
    }

    private fun create(masterKey: MasterKey) = EncryptedSharedPreferences.create(
        context,
        FILE_NAME,
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    override fun read(): String? = prefs.getString(KEY_JWT, null)?.takeIf { it.isNotEmpty() }

    override fun write(token: String) {
        prefs.edit().putString(KEY_JWT, token).apply()
    }

    override fun clear() {
        prefs.edit().remove(KEY_JWT).apply()
    }

    private companion object {
        const val FILE_NAME = "lokips_secure_prefs"
        const val KEY_JWT = "jwt"
    }
}
