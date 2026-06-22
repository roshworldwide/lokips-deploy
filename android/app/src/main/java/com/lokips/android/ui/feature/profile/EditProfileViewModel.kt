package com.lokips.android.ui.feature.profile

import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.UpdateProfilePayload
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

    data class UiState(
        val name: String = "",
        val bio: String = "",
        val location: String = "",
        val website: String = "",
        val tagline: String = "",
        val currentRole: String = "",
        val professionalCompany: String = "",
        val industry: String = "",
        val openToWork: Boolean = false,
        val isHiring: Boolean = false,
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    // Checkmarks/crowns/badge emoji are stripped from display names (web VERIFY_CHARS parity).
    private val verifyChars = "✅✓✔☑👑♔♕🟡🟦🟨🔵".toSet()

    init {
        sessionManager.user?.let { u ->
            _ui.value = UiState(
                name = u.name, bio = u.bio, location = u.location.orEmpty(), website = u.website.orEmpty(),
                tagline = u.tagline.orEmpty(), currentRole = u.currentRole.orEmpty(),
                professionalCompany = u.professionalCompany.orEmpty(), industry = u.industry.orEmpty(),
                openToWork = u.openToWork, isHiring = u.isHiring, avatarUrl = u.avatar, bannerUrl = u.banner,
            )
        }
    }

    fun setName(v: String) = _ui.update { it.copy(name = strip(v).take(50)) }
    fun setBio(v: String) = _ui.update { it.copy(bio = v.take(160)) }
    fun setLocation(v: String) = _ui.update { it.copy(location = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v) }
    fun setTagline(v: String) = _ui.update { it.copy(tagline = v) }
    fun setCurrentRole(v: String) = _ui.update { it.copy(currentRole = v) }
    fun setCompany(v: String) = _ui.update { it.copy(professionalCompany = v) }
    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setOpenToWork(v: Boolean) = _ui.update { it.copy(openToWork = v) }
    fun setHiring(v: Boolean) = _ui.update { it.copy(isHiring = v) }

    fun pickAvatar(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(avatarUrl = url) } }
    fun pickBanner(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(bannerUrl = url) } }

    private fun upload(uri: Uri, onUrl: (String) -> Unit) {
        _ui.update { it.copy(uploading = true, error = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) }
            val url = bytes?.let { runCatching { uploadRepository.upload(it, "image.jpg", "image/jpeg").url }.getOrNull() }
            _ui.update { if (url != null) { onUrl(url); it.copy(uploading = false) } else it.copy(uploading = false, error = "Image upload failed.") }
        }
    }

    fun save(onDone: () -> Unit) {
        val s = _ui.value
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val ok = sessionManager.updateProfile(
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
                ),
            )
            if (ok) onDone()
            else _ui.update { it.copy(isSubmitting = false, error = sessionManager.lastError.value?.message ?: "Couldn't save profile.") }
        }
    }

    private fun strip(s: String): String = s.filterNot { it in verifyChars }
}
