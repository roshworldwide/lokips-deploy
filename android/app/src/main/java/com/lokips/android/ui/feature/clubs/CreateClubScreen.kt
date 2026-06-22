package com.lokips.android.ui.feature.clubs

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.Club
import com.lokips.android.data.model.CreateClubPayload
import com.lokips.android.data.repository.ClubRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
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

/**
 * Form to create a new club — port of iOS `CreateClubView`. On success it
 * navigates into the new club's detail via [onCreated] (parent wires this to
 * push ClubDetail and pop the form).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateClubScreen(
    onBack: () -> Unit,
    onCreated: (Club) -> Unit,
    viewModel: CreateClubViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.created) {
        ui.created?.let(onCreated)
    }

    val avatarPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { it?.let(viewModel::pickAvatar) }
    val bannerPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { it?.let(viewModel::pickBanner) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("New club", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Text("Cancel", style = LokipsType.sans(15), color = colors.ink)
                }
            },
            actions = {
                Box(
                    Modifier
                        .padding(end = 16.dp)
                        .clickable(enabled = viewModel.canSubmit(ui) && !ui.isSubmitting) {
                            viewModel.submit()
                        },
                ) {
                    if (ui.isSubmitting) {
                        CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    } else {
                        Text(
                            "Create",
                            style = LokipsType.sans(15, FontWeight.Bold),
                            color = if (viewModel.canSubmit(ui)) colors.blue else colors.muted,
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            // Banner + overlapping avatar, both tappable to upload.
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(120.dp)
                    .clickable {
                        bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
            ) {
                if (!ui.bannerUrl.isNullOrBlank()) {
                    AsyncImage(ui.bannerUrl, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else {
                    Box(
                        Modifier
                            .fillMaxSize()
                            .background(
                                Brush.linearGradient(
                                    listOf(
                                        Color(0xFF5E5CE6).copy(alpha = 0.25f),
                                        Color(0xFF30B0C7).copy(alpha = 0.25f),
                                    ),
                                ),
                            ),
                    )
                }
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.18f)), Alignment.Center) {
                    Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(22.dp))
                }
                Box(
                    Modifier
                        .align(Alignment.BottomStart)
                        .offset(x = 16.dp, y = 32.dp)
                        .clickable {
                            avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        },
                ) {
                    Box(Modifier.clip(CircleShape).border(4.dp, colors.background, CircleShape)) {
                        UserAvatar(ui.name.ifBlank { "Club" }, ui.avatarUrl, size = 64.dp)
                    }
                    Box(
                        Modifier.size(64.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.3f)),
                        Alignment.Center,
                    ) {
                        Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(16.dp))
                    }
                }
            }
            Box(Modifier.height(36.dp))

            Column(
                Modifier.padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                // MARK: Identity
                SectionLabel("Identity")
                Labeled("Name") {
                    LokipsTextField(ui.name, viewModel::setName, placeholder = "Name", imeAction = ImeAction.Next)
                }
                Labeled("Description") {
                    LokipsTextField(
                        ui.description,
                        viewModel::setDescription,
                        placeholder = "Description",
                        singleLine = false,
                    )
                }
                Labeled("Category") {
                    LokipsTextField(
                        ui.category,
                        viewModel::setCategory,
                        placeholder = "Category (e.g. Engineering)",
                        imeAction = ImeAction.Next,
                    )
                }

                // MARK: Privacy
                SectionLabel("Privacy")
                ToggleRow("Private club", ui.isPrivate, viewModel::setPrivate)
                if (ui.isPrivate) {
                    ToggleRow("Require admin approval", ui.requiresApproval, viewModel::setRequiresApproval)
                }

                // MARK: Tags
                SectionLabel("Tags")
                LokipsTextField(
                    ui.tagsRaw,
                    viewModel::setTagsRaw,
                    placeholder = "comma,separated,tags",
                    imeAction = ImeAction.Done,
                )
                Text(
                    "Up to 20 tags. Used for discovery.",
                    style = LokipsType.sans(12),
                    color = colors.muted,
                )

                ui.error?.let {
                    Text(it, style = LokipsType.sans(13), color = colors.error)
                }
            }
            Box(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    val colors = LokipsTheme.colors
    Text(
        text.uppercase(),
        style = LokipsType.sans(12, FontWeight.SemiBold),
        color = colors.muted,
        modifier = Modifier.padding(top = 4.dp),
    )
}

@Composable
private fun Labeled(label: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        content()
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(16), color = colors.ink, modifier = Modifier.weight(1f))
        Switch(
            checked = checked,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(checkedTrackColor = colors.blue, checkedThumbColor = Color.White),
        )
    }
}

@HiltViewModel
class CreateClubViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val clubRepository: ClubRepository,
    private val uploadRepository: UploadRepository,
) : ViewModel() {

    data class UiState(
        val name: String = "",
        val description: String = "",
        val category: String = "",
        val isPrivate: Boolean = false,
        val requiresApproval: Boolean = false,
        val tagsRaw: String = "",
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val created: Club? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun setName(v: String) = _ui.update { it.copy(name = v) }
    fun setDescription(v: String) = _ui.update { it.copy(description = v) }
    fun setCategory(v: String) = _ui.update { it.copy(category = v) }
    fun setPrivate(v: Boolean) = _ui.update { it.copy(isPrivate = v) }
    fun setRequiresApproval(v: Boolean) = _ui.update { it.copy(requiresApproval = v) }
    fun setTagsRaw(v: String) = _ui.update { it.copy(tagsRaw = v) }

    /** Mirrors iOS `canSubmit`: trimmed name >= 2 chars. */
    fun canSubmit(state: UiState): Boolean = state.name.trim().length >= 2

    fun pickAvatar(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(avatarUrl = url) } }
    fun pickBanner(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(bannerUrl = url) } }

    private fun upload(uri: Uri, onUrl: (String) -> Unit) {
        _ui.update { it.copy(uploading = true, error = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) }
            val url = bytes?.let {
                runCatching { uploadRepository.upload(it, "image.jpg", "image/jpeg").url }.getOrNull()
            }
            _ui.update {
                if (url != null) {
                    onUrl(url)
                    it.copy(uploading = false)
                } else {
                    it.copy(uploading = false, error = "Image upload failed.")
                }
            }
        }
    }

    fun submit() {
        val s = _ui.value
        if (!canSubmit(s) || s.isSubmitting) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val tags = s.tagsRaw
                .split(",")
                .map { it.trim() }
                .filter { it.isNotEmpty() }
            val payload = CreateClubPayload(
                name = s.name.trim(),
                description = s.description.trim(),
                category = s.category.trim().takeIf { it.isNotEmpty() }?.lowercase(),
                isPrivate = s.isPrivate,
                requiresApproval = s.isPrivate && s.requiresApproval,
                avatar = s.avatarUrl,
                banner = s.bannerUrl,
                tags = tags,
            )
            val result = runCatching { clubRepository.create(payload) }
            result
                .onSuccess { club -> _ui.update { it.copy(isSubmitting = false, created = club) } }
                .onFailure { e -> _ui.update { it.copy(isSubmitting = false, error = e.message ?: "Couldn't create club.") } }
        }
    }
}
