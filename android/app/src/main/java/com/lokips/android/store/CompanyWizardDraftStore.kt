package com.lokips.android.store

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Serializable
data class CompanyWizardDraft(
    val step: Int = 1,
    val verified: Boolean = false,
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
