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
        val experience: String = "",
        val education: String = "",
        val portfolio: String = "",
        val achievements: String = "",
        val certifications: List<Cert> = emptyList(),
        val openToWork: Boolean = false,
        val isHiring: Boolean = false,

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
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    // Checkmarks/crowns/badge emoji are stripped from display names (web VERIFY_CHARS parity).
    private val verifyChars = "✅✓✔☑👑♔♕🟡🟦🟨🔵".toSet()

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
                openToWork = u.openToWork,
                isHiring = u.isHiring,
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

    fun setName(v: String) = _ui.update { it.copy(name = strip(v).take(50)) }
    fun setBio(v: String) = _ui.update { it.copy(bio = v.take(160)) }
    fun setLocation(v: String) = _ui.update { it.copy(location = v.take(30)) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v.take(100)) }
    fun setBirthday(v: String) = _ui.update { it.copy(birthday = v) }
    fun setSkills(v: String) = _ui.update { it.copy(skills = v.take(100)) }
    fun setTagline(v: String) = _ui.update { it.copy(tagline = v.take(100)) }
    fun setCurrentRole(v: String) = _ui.update { it.copy(currentRole = v.take(100)) }
    fun setCompany(v: String) = _ui.update { it.copy(professionalCompany = v.take(100)) }
    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setExperience(v: String) = _ui.update { it.copy(experience = v) }
    fun setEducation(v: String) = _ui.update { it.copy(education = v.take(100)) }
    fun setPortfolio(v: String) = _ui.update { it.copy(portfolio = v.take(100)) }
    fun setAchievements(v: String) = _ui.update { it.copy(achievements = v) }
    fun setOpenToWork(v: Boolean) = _ui.update { it.copy(openToWork = v) }

    // Web parity: enabling Hiring turns Open to Work off (mutually exclusive).
    fun setHiring(v: Boolean) = _ui.update {
        it.copy(isHiring = v, openToWork = if (v) false else it.openToWork)
    }

    fun addCertification(name: String) {
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return
        _ui.update { it.copy(certifications = it.certifications + Cert(trimmed, file = "")) }
    }

    fun removeCertification(index: Int) = _ui.update {
        it.copy(certifications = it.certifications.filterIndexed { i, _ -> i != index })
    }

    // Company setters
    fun setCompanyName(v: String) = _ui.update { it.copy(companyName = strip(v).take(100)) }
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
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val payload = if (s.isCompany) {
                UpdateProfilePayload(
                    name = strip(s.companyName).trim(),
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
                    isHiring = s.isHiring,
                    // NOTE: company email is the account email (identity field) —
                    // not editable here. address round-trips as of backend v18.
                )
            } else {
                UpdateProfilePayload(
                    name = strip(s.name).trim(),
                    bio = s.bio.trim(),
                    avatar = s.avatarUrl,
                    banner = s.bannerUrl,
                    tagline = s.tagline.ifEmpty { null },
                    industry = s.industry.ifEmpty { null },
                    currentRole = s.currentRole.ifEmpty { null },
                    professionalCompany = s.professionalCompany.ifEmpty { null },
                    website = s.website.ifEmpty { null },
                    location = s.location.ifEmpty { null },
                    openToWork = s.openToWork,
                    isHiring = s.isHiring,
                    birthday = s.birthday.ifEmpty { null },
                    skills = s.skills.split(',').map { it.trim() }.filter { it.isNotEmpty() },
                    // NOTE: experience/education/portfolio/achievements/
                    // certifications still aren't in the backend update schema.
                )
            }
            val ok = sessionManager.updateProfile(payload)
            if (ok) onDone()
            else _ui.update { it.copy(isSubmitting = false, error = sessionManager.lastError.value?.message ?: "Couldn't save profile.") }
        }
    }

    private fun strip(s: String): String = s.filterNot { it in verifyChars }
}
