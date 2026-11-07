package com.lokips.android.core.refer

import android.content.Context
import android.provider.Settings
import android.util.Log
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.IntegrityTokenRequest
import com.lokips.android.core.common.FeatureFlags
import com.lokips.android.data.repository.ReferRepository
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.suspendCancellableCoroutine
import java.security.MessageDigest
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

private const val TAG = "ReferDeviceCheck"

/**
 * The device check (pack C4, B9): proof that a referral came from a real
 * phone, and that this phone has not already claimed.
 *
 * Runs **once per sign-in**, best effort. Everything here can fail — Play
 * Services may be absent, the device may be an emulator, the user may be
 * offline — and none of those failures are the user's problem to solve, so
 * nothing is surfaced. The server answers 204 either way and simply does not
 * count an account whose check never arrived; the Refer page already explains
 * that with "Open Lokips on your phone once to verify it."
 *
 * **It is not a security boundary on its own.** The verdict is signed by
 * Google and must be verified server-side against Lokips's package and the
 * request hash (C4). A token this app merely forwards proves nothing until the
 * backend checks it.
 */
@Singleton
class ReferDeviceCheck @Inject constructor(
    @ApplicationContext private val context: Context,
    private val repo: ReferRepository,
) {
    /** The id this app last reported a check for, so a resumed app does not redo it. */
    private var lastCheckedUserId: String? = null

    suspend fun runFor(userId: String) {
        if (!FeatureFlags.isOn(context, FeatureFlags.Flag.REFER_V1)) return
        if (lastCheckedUserId == userId) return
        lastCheckedUserId = userId

        val hash = androidIdHash()
        val token = runCatching { integrityToken(hash ?: randomNonce()) }
            .onFailure { Log.i(TAG, "integrity unavailable: ${it.message}") }
            .getOrNull()

        // Still reported without a token: the hash alone lets the server tie
        // this account to a phone, which is what "one gift per phone" needs.
        runCatching { repo.deviceCheck(token, hash) }
            .onFailure { Log.i(TAG, "device check not delivered: ${it.message}") }
    }

    fun forget() {
        lastCheckedUserId = null
    }

    /**
     * `SHA-256(ANDROID_ID + salt)`. ANDROID_ID survives a reinstall and is
     * per-app-signing-key, so it identifies the phone without identifying the
     * person; the salt stops the hash being looked up against another app's
     * copy of the same id.
     *
     * Null when the id cannot be read (it can be absent on some ROMs) — the
     * check then rests on the integrity verdict alone.
     */
    private fun androidIdHash(): String? {
        val id = runCatching {
            Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        }.getOrNull()
        if (id.isNullOrBlank()) return null
        val digest = MessageDigest.getInstance("SHA-256").digest((id + DEVICE_SALT).toByteArray())
        return digest.joinToString("") { "%02x".format(it) }
    }

    /**
     * [requestHash] binds the verdict to this request, so a token captured
     * from one phone cannot be replayed for another account. The server must
     * check it matches (C4) — without that check the token is decoration.
     */
    private suspend fun integrityToken(requestHash: String): String =
        suspendCancellableCoroutine { cont ->
            val manager = IntegrityManagerFactory.create(context)
            // The nonce is mandatory and must be URL-safe base64 of 16..500
            // characters; lowercase hex satisfies both.
            val request = IntegrityTokenRequest.builder().setNonce(requestHash).build()
            manager.requestIntegrityToken(request)
                .addOnSuccessListener { cont.resume(it.token()) }
                .addOnFailureListener { cont.resumeWithException(it) }
        }

    /** Used when ANDROID_ID is unreadable, so the request still has a valid nonce. */
    private fun randomNonce(): String = java.util.UUID.randomUUID().toString().replace("-", "")

    private companion object {
        /**
         * Fixed, and shared with nothing. Rotating it would orphan every hash
         * already stored against a claim, so it has to outlive the campaign.
         */
        const val DEVICE_SALT = "lokips.refer.v1"
    }
}
