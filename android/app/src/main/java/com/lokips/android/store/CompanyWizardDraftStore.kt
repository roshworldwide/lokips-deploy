package com.lokips.android.store

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Everything the create-company wizard has collected so far, minus the password
 * (a secret we never persist — and once [verified] is true the account exists, so
 * it is no longer needed).
 *
 * [step] is where to resume; [verified] records that the emailed code was
 * confirmed, which is the moment the company ACCOUNT became real.
 */
@Serializable
data class CompanyWizardDraft(
    val step: Int = 1,
    val verified: Boolean = false,
    /**
     * The account this draft belongs to — only known once verification created it.
     * A resume must match on this so one account's half-finished registration can
     * never pre-fill another's on a shared device.
     */
    val userId: String? = null,
    val name: String = "",
    val username: String = "",
    val industry: String = "",
    val size: String = "",
    val website: String = "",
    val email: String = "",
    val phoneDialCode: String = "",
    val phone: String = "",
    val country: String = "",
    val city: String = "",
    val address: String = "",
    val tagline: String = "",
    val description: String = "",
    val adminEmail: String = "",
    val avatarUrl: String? = null,
    val bannerUrl: String? = null,
)

/**
 * The create-company wizard's resumable draft, persisted as JSON in
 * SharedPreferences (`lokips_company_wizard` / `draft`). Not a secret — the
 * password is deliberately absent — so a plain `SharedPreferences`, like
 * [MultiAccountStore] and `LocalSettingsStore`.
 *
 * Why it exists (client 2026-08-11): a company account is NOT registered until
 * its email is verified, and leaving before that must discard everything. But the
 * moment verification succeeds the account IS registered — so if the app is then
 * killed before the company profile is saved, reopening has to bring the user
 * back to the remaining steps instead of dropping them into the app with no
 * company. This is what lets that resumed wizard come back pre-filled.
 */
@Singleton
class CompanyWizardDraftStore @Inject constructor(
    @ApplicationContext context: Context,
    private val json: Json,
) {
    private val prefs = context.getSharedPreferences("lokips_company_wizard", Context.MODE_PRIVATE)

    fun read(): CompanyWizardDraft? =
        prefs.getString(KEY, null)
            ?.let { runCatching { json.decodeFromString(CompanyWizardDraft.serializer(), it) }.getOrNull() }

    fun write(draft: CompanyWizardDraft) {
        prefs.edit().putString(KEY, json.encodeToString(CompanyWizardDraft.serializer(), draft)).apply()
    }

    fun clear() {
        prefs.edit().remove(KEY).apply()
    }

    private companion object {
        const val KEY = "draft"
    }
}
