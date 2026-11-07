package com.lokips.android.ui.feature.profile

import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.UpdateProfilePayload
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

@HiltViewModel
class EditProfileViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val sessionManager: SessionManager,
    private val uploadRepository: UploadRepository,
) : ViewModel() {

    /** A single certification row — mirrors web `{ name, file }`. */
    data class Cert(val name: String, val file: String = "")

    data class UiState(
        // Account type drives which field set is rendered (individual vs company).
        val isCompany: Boolean = false,

        // Shared / individual fields
        val name: String = "",
        val bio: String = "",
        val location: String = "",
        val website: String = "",
        val birthday: String = "",
        val skills: String = "",
        val tagline: String = "",
        val currentRole: String = "",
        val professionalCompany: String = "",
        val industry: String = "",
        val education: String = "",
        val portfolio: String = "",
        val achievements: String = "",
        val certifications: List<Cert> = emptyList(),

        // Company-only fields
        val companyName: String = "",
        val description: String = "",
        val companySize: String = "",
        val email: String = "",
        val phone: String = "",
        val country: String = "",
        val city: String = "",
        val address: String = "",

        // Images
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,

        val uploading: Boolean = false,
        // Which tile is currently uploading, so only that one shows a spinner.
        val uploadingAvatar: Boolean = false,
        val uploadingBanner: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        /** Shown under the name field: the badge-symbol rule, on device or as the server sent it. */
        val nameError: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()


    init {
        sessionManager.user?.let { u ->
            val company = u.type == UserType.COMPANY
            _ui.value = UiState(
                isCompany = company,
                name = u.name,
                bio = u.bio,
                location = u.location.orEmpty(),
                website = u.website.orEmpty(),
                tagline = u.tagline.orEmpty(),
                currentRole = u.currentRole.orEmpty(),
                professionalCompany = u.professionalCompany.orEmpty(),
                industry = u.industry.orEmpty(),
                birthday = u.birthday.orEmpty(),
                skills = u.skills.joinToString(", "),
                // Company prefill
                companyName = if (company) u.name else "",
                description = u.description.orEmpty(),
                companySize = u.companySize.orEmpty(),
                email = if (company) u.email else "",
                phone = u.phone.orEmpty(),
                country = u.country.orEmpty(),
                city = u.city.orEmpty(),
                address = u.address.orEmpty(),
                avatarUrl = u.avatar,
                bannerUrl = u.banner,
            )
        }
    }

    fun setName(v: String) = _ui.update { it.copy(name = v.take(50), nameError = nameRuleError(v)) }
    fun setBio(v: String) = _ui.update { it.copy(bio = v.take(160)) }
    fun setLocation(v: String) = _ui.update { it.copy(location = v.take(30)) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v.take(100)) }
    fun setBirthday(v: String) = _ui.update { it.copy(birthday = v) }
    fun setSkills(v: String) = _ui.update { it.copy(skills = v.take(100)) }
    fun setTagline(v: String) = _ui.update { it.copy(tagline = v.take(100)) }
    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setEducation(v: String) = _ui.update { it.copy(education = v.take(100)) }
    fun setPortfolio(v: String) = _ui.update { it.copy(portfolio = v.take(100)) }
    fun setAchievements(v: String) = _ui.update { it.copy(achievements = v) }

    fun addCertification(name: String) {
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return
        _ui.update { it.copy(certifications = it.certifications + Cert(trimmed, file = "")) }
    }

    fun removeCertification(index: Int) = _ui.update {
        it.copy(certifications = it.certifications.filterIndexed { i, _ -> i != index })
    }

    // Company setters
    fun setCompanyName(v: String) = _ui.update { it.copy(companyName = v.take(100), nameError = nameRuleError(v)) }
    fun setDescription(v: String) = _ui.update { it.copy(description = v.take(500)) }
    fun setCompanySize(v: String) = _ui.update { it.copy(companySize = v.take(50)) }
    fun setEmail(v: String) = _ui.update { it.copy(email = v.take(100)) }
    fun setPhone(v: String) = _ui.update { it.copy(phone = v.take(20)) }
    fun setCountry(v: String) = _ui.update { it.copy(country = v.take(50)) }
    fun setCity(v: String) = _ui.update { it.copy(city = v.take(50)) }
    fun setAddress(v: String) = _ui.update { it.copy(address = v.take(200)) }

    fun pickAvatar(uri: Uri) = upload(uri, avatar = true) { url -> _ui.update { it.copy(avatarUrl = url) } }
    fun pickBanner(uri: Uri) = upload(uri, avatar = false) { url -> _ui.update { it.copy(bannerUrl = url) } }
    fun removeBanner() = _ui.update { it.copy(bannerUrl = null) }

    private fun upload(uri: Uri, avatar: Boolean, onUrl: (String) -> Unit) {
        _ui.update {
            it.copy(
                uploading = true,
                uploadingAvatar = if (avatar) true else it.uploadingAvatar,
                uploadingBanner = if (!avatar) true else it.uploadingBanner,
                error = null,
            )
        }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) }
            val url = bytes?.let { runCatching { uploadRepository.upload(it, "image.jpg", "image/jpeg").url }.getOrNull() }
            _ui.update {
                val cleared = it.copy(uploading = false, uploadingAvatar = false, uploadingBanner = false)
                if (url != null) { onUrl(url); cleared } else cleared.copy(error = "Image upload failed.")
            }
        }
    }

    fun save(onDone: () -> Unit) {
        val s = _ui.value
        if (nameRuleError(if (s.isCompany) s.companyName else s.name) != null) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val payload = if (s.isCompany) {
                UpdateProfilePayload(
                    name = s.companyName.trim(),
                    website = s.website.ifEmpty { null },
                    avatar = s.avatarUrl,
                    banner = s.bannerUrl,
                    tagline = s.tagline.ifEmpty { null },
                    description = s.description.ifEmpty { null },
                    industry = s.industry.ifEmpty { null },
                    companySize = s.companySize.ifEmpty { null },
                    phone = s.phone.ifEmpty { null },
                    country = s.country.ifEmpty { null },
                    city = s.city.ifEmpty { null },
                    address = s.address.ifEmpty { null },
                    // NOTE: company email is the account email (identity field) —
                    // not editable here. address round-trips as of backend v18.
                )
            } else {
                UpdateProfilePayload(
                    name = s.name.trim(),
                    bio = s.bio.trim(),
                    avatar = s.avatarUrl,
                    banner = s.bannerUrl,
                    tagline = s.tagline.ifEmpty { null },
                    industry = s.industry.ifEmpty { null },
                    currentRole = s.currentRole.ifEmpty { null },
                    professionalCompany = s.professionalCompany.ifEmpty { null },
                    website = s.website.ifEmpty { null },
                    location = s.location.ifEmpty { null },
                    birthday = s.birthday.ifEmpty { null },
                    skills = s.skills.split(',').map { it.trim() }.filter { it.isNotEmpty() },
                    // NOTE: experience/education/portfolio/achievements/
                    // certifications still aren't in the backend update schema.
                )
            }
            val ok = sessionManager.updateProfile(payload)
            if (ok) onDone()
            else {
                val msg = sessionManager.lastError.value?.message
                // The server's name rule (422) belongs under the name field, word for word.
                if (msg == NAME_RULE_MESSAGE) _ui.update { it.copy(isSubmitting = false, nameError = msg) }
                else _ui.update { it.copy(isSubmitting = false, error = msg ?: "Couldn't save profile.") }
            }
        }
    }
}

/** Same text the backend sends (`lib/displayName.ts`) and iOS shows. */
internal const val NAME_RULE_MESSAGE = "Names can't include check marks or badge symbols."

/**
 * Tick- and badge-like symbols a display name may not carry, or it would pass
 * for the verified seal or a plan badge (handoff 27 Oct 2026, items 5 and 6
 * Part C). Code points, not chars: most are outside the BMP. Checked after
 * NFKC so look-alike forms fold into these. It replaced a filter that dropped
 * single UTF-16 halves and so mangled unrelated emoji in names.
 */
private val BADGE_SYMBOLS = setOf(
    0x2713, 0x2714, 0x2705, 0x2611, 0x1F5F8, 0x1F5F9, 0x221A, 0x1F535, 0x1F4A0, // item 5
    0x1F451, 0x2654, 0x2655, 0x265A, 0x265B, 0x1F6E1, 0x1F3C5, 0x1F396, 0x1F48E, // item 6
)

internal fun nameHasBadgeSymbols(name: String): Boolean =
    java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFKC).codePoints().anyMatch { it in BADGE_SYMBOLS }

internal fun nameRuleError(name: String): String? = if (nameHasBadgeSymbols(name)) NAME_RULE_MESSAGE else null

