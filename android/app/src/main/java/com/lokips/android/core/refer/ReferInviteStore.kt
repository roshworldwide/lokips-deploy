package com.lokips.android.core.refer

import android.content.Context
import android.util.Log
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

private const val TAG = "ReferInvite"
private const val PREFS = "lokips_refer"
private const val KEY_CODE = "invite_code"
private const val KEY_REFERRER_READ = "install_referrer_read"

/**
 * The invite code a new account signs up with (pack C3).
 *
 * It can arrive two ways, and both land here:
 *  - **an App Link** — the app was already installed and `lokips.com/invite/x`
 *    was tapped;
 *  - **the Play install referrer** — the app was not installed, so the invite
 *    page sent them to Google Play with `referrer=invite%3Dx`.
 *
 * The referrer is only readable for a short window after install, so it is
 * read on first launch rather than when sign-up is reached.
 *
 * **This is a code, not a session.** The pack bans tokens in
 * `SharedPreferences`; an invite code is public — it is in a URL people post —
 * so plain prefs are the right place for it.
 */
@Singleton
class ReferInviteStore @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val prefs get() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** The pending code, or null. Prefilled into sign-up; cleared once used. */
    var code: String?
        get() = prefs.getString(KEY_CODE, null)
        set(value) {
            prefs.edit().apply { if (value == null) remove(KEY_CODE) else putString(KEY_CODE, value) }.apply()
        }

    fun clear() {
        code = null
    }

    /**
     * Read Play's install referrer once, ever.
     *
     * An App Link code already in hand wins: it is this install's actual
     * invite, while the referrer may be from an earlier install of the app on
     * the same account.
     */
    fun readInstallReferrerOnce() {
        if (prefs.getBoolean(KEY_REFERRER_READ, false)) return
        val client = InstallReferrerClient.newBuilder(context).build()
        runCatching {
            client.startConnection(object : InstallReferrerStateListener {
                override fun onInstallReferrerSetupFinished(responseCode: Int) {
                    if (responseCode == InstallReferrerClient.InstallReferrerResponse.OK) {
                        val referrer = runCatching { client.installReferrer.installReferrer }.getOrNull()
                        inviteCodeFrom(referrer)?.let { found -> if (code == null) code = found }
                    }
                    // Marked read on any terminal answer: a referrer that is
                    // not available now will not become available later, and
                    // retrying every launch just keeps a service binding open.
                    prefs.edit().putBoolean(KEY_REFERRER_READ, true).apply()
                    runCatching { client.endConnection() }
                }

                override fun onInstallReferrerServiceDisconnected() = Unit
            })
        }.onFailure { Log.i(TAG, "install referrer unavailable: ${it.message}") }
    }

    private companion object {
        /** `...&referrer=invite%3Dgocha7k2` arrives already decoded as `invite=gocha7k2`. */
        fun inviteCodeFrom(referrer: String?): String? =
            referrer
                ?.split('&')
                ?.firstOrNull { it.startsWith("invite=") }
                ?.removePrefix("invite=")
                ?.lowercase()
                ?.takeIf { it.isNotBlank() && it.all(Char::isLetterOrDigit) }
    }
}
