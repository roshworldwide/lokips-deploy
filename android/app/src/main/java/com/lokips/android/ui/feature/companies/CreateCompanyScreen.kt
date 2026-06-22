package com.lokips.android.ui.feature.companies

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.data.model.Company
import com.lokips.android.data.model.CreateCompanyPayload
import com.lokips.android.data.repository.CompanyRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.PillKind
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

/** Industry catalog — mirrors the web/iOS `CreateCompany` flow. */
private val INDUSTRIES = listOf(
    "Technology", "Finance", "Healthcare", "Education", "Manufacturing",
    "Retail", "Real Estate", "Consulting", "Marketing & Advertising", "Media & Entertainment",
    "Transportation", "Energy", "Agriculture", "Construction", "Hospitality", "Other",
)

/** Company-size buckets — mirrors the web/iOS `CreateCompany` flow. */
private val SIZES = listOf(
    "1-10 employees", "11-50 employees", "51-200 employees", "201-500 employees",
    "501-1000 employees", "1001-5000 employees", "5001-10000 employees", "10000+ employees",
)

/**
 * Create-company wizard — port of iOS `CreateCompanyView` (signed-in branch).
 * Steps mirror the web: Basic Information → Contact & Location → About Your
 * Company. On success [onCreated] fires with the new company (parent pushes the
 * profile and pops the form).
 *
 * Scope note: the iOS unauthenticated "company account" path (sign-up +
 * credentials step) is intentionally out of scope here — see BACKEND-GAP notes.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateCompanyScreen(
    onBack: () -> Unit,
    onCreated: (Company) -> Unit,
    vm: CreateCompanyViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.created) {
        ui.created?.let { toast.show("Company created", Icons.Filled.Check, colors.success); onCreated(it) }
    }

    val avatarPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { it?.let(vm::pickAvatar) }
    val bannerPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { it?.let(vm::pickBanner) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {},
            navigationIcon = {
                IconButton(onClick = { if (ui.step > 1) vm.back() else onBack() }) {
                    Icon(
                        if (ui.step > 1) Icons.AutoMirrored.Filled.ArrowBack else Icons.Filled.Close,
                        "Back",
                        tint = colors.ink,
                    )
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            Header(step = ui.step, totalSteps = TOTAL_STEPS, stepLabel = ui.stepLabel)

            // Banner + overlapping avatar, both tappable to upload.
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(120.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable {
                        bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
            ) {
                if (!ui.bannerUrl.isNullOrBlank()) {
                    AsyncImage(ui.bannerUrl, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else {
                    Box(
                        Modifier.fillMaxSize().background(
                            Brush.linearGradient(
                                listOf(
                                    Color(0xFF7856FF).copy(alpha = 0.2f),
                                    Color(0xFF1D9BF0).copy(alpha = 0.2f),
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
                        UserAvatar(ui.name.ifBlank { "Company" }, ui.avatarUrl, size = 64.dp)
                    }
                    Box(
                        Modifier.size(64.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.3f)),
                        Alignment.Center,
                    ) {
                        Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(16.dp))
                    }
                }
            }
            Box(Modifier.height(20.dp))

            when (ui.step) {
                1 -> Step1(ui, vm)
                2 -> Step2(ui, vm)
                else -> Step3(ui, vm)
            }

            ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

            LokipsPillButton(
                text = if (ui.step < TOTAL_STEPS) "Next" else "Create Company",
                onClick = vm::advance,
                kind = PillKind.FILLED,
                enabled = !ui.isSubmitting && !ui.uploading,
            )
            Box(Modifier.height(12.dp))
        }
    }
}

private const val TOTAL_STEPS = 3

@Composable
private fun Header(step: Int, totalSteps: Int, stepLabel: String) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Filled.Business, null, tint = colors.blue, modifier = Modifier.size(22.dp))
            Text("Create Company Account", style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
        }
        Text(
            "Step $step of $totalSteps - $stepLabel",
            style = LokipsType.sans(14),
            color = colors.muted,
        )
        // Progress bar.
        Box(
            Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(50))
                .background(colors.hover),
        ) {
            Box(
                Modifier
                    .fillMaxWidth(step.toFloat() / totalSteps.toFloat())
                    .height(6.dp)
                    .clip(RoundedCornerShape(50))
                    .background(colors.blue),
            )
        }
    }
}

// MARK: - Steps

@Composable
private fun Step1(ui: CreateCompanyViewModel.UiState, vm: CreateCompanyViewModel) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        LabeledField("Company Name *") {
            LokipsTextField(ui.name, vm::setName, placeholder = "Enter your company name", imeAction = ImeAction.Next)
        }
        MenuField("Industry *", ui.industry, INDUSTRIES, "Select industry", vm::setIndustry)
        MenuField("Company Size *", ui.size, SIZES, "Select company size", vm::setSize)
    }
}

@Composable
private fun Step2(ui: CreateCompanyViewModel.UiState, vm: CreateCompanyViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        LabeledField("Website") {
            LokipsTextField(
                ui.website, vm::setWebsite,
                placeholder = "https://www.example.com",
                keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next,
            )
        }
        LabeledField("Country *") {
            LokipsTextField(ui.country, vm::setCountry, placeholder = "India", imeAction = ImeAction.Next)
        }
        LabeledField("City *") {
            LokipsTextField(ui.city, vm::setCity, placeholder = "Mumbai", imeAction = ImeAction.Next)
        }
        LabeledField("Address") {
            LokipsTextField(ui.address, vm::setAddress, placeholder = "123 Street, Wadala, 400031")
        }
    }
}

@Composable
private fun Step3(ui: CreateCompanyViewModel.UiState, vm: CreateCompanyViewModel) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        LabeledField("Tagline") {
            LokipsTextField(
                ui.tagline, vm::setTagline,
                placeholder = "A short, catchy tagline (e.g., 'Innovating the future')",
            )
            Text(
                "${ui.tagline.length}/100 characters",
                style = LokipsType.sans(12),
                color = colors.muted,
                textAlign = TextAlign.End,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        LabeledField("Company Description *") {
            LokipsTextField(
                ui.description, vm::setDescription,
                placeholder = "Tell us about your company, what you do, your mission, and values...",
                singleLine = false,
            )
            Text(
                "${ui.description.length}/2000 characters",
                style = LokipsType.sans(12),
                color = colors.muted,
                textAlign = TextAlign.End,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

// MARK: - Field helpers

@Composable
private fun LabeledField(label: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        content()
    }
}

/** Tap-to-open option picker — port of iOS `menuField` (Menu of options). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MenuField(
    label: String,
    selection: String,
    options: List<String>,
    placeholder: String,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }

    LabeledField(label) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(10.dp))
                .border(1.dp, colors.border, RoundedCornerShape(10.dp))
                .clickable { open = true }
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                selection.ifEmpty { placeholder },
                style = LokipsType.sans(15),
                color = if (selection.isEmpty()) colors.muted else colors.ink,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Filled.KeyboardArrowDown, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
    }

    if (open) {
        ModalBottomSheet(
            onDismissRequest = { open = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = colors.background,
        ) {
            LazyColumn {
                items(options, key = { it }) { opt ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable { onSelect(opt); open = false }
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(opt, style = LokipsType.sans(16), color = colors.ink, modifier = Modifier.weight(1f))
                        if (opt == selection) {
                            Icon(Icons.Filled.Check, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }
    }
}

@HiltViewModel
class CreateCompanyViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val companyRepository: CompanyRepository,
    private val uploadRepository: UploadRepository,
) : ViewModel() {

    data class UiState(
        val step: Int = 1,
        // Step 1
        val name: String = "",
        val industry: String = "",
        val size: String = "",
        // Step 2
        val website: String = "",
        val country: String = "India",
        val city: String = "",
        val address: String = "",
        // Step 3
        val tagline: String = "",
        val description: String = "",
        // Media
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val created: Company? = null,
    ) {
        val stepLabel: String
            get() = when (step) {
                1 -> "Basic Information"
                2 -> "Contact & Location"
                else -> "About Your Company"
            }
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun setName(v: String) = _ui.update { it.copy(name = v) }
    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setSize(v: String) = _ui.update { it.copy(size = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v) }
    fun setCountry(v: String) = _ui.update { it.copy(country = v) }
    fun setCity(v: String) = _ui.update { it.copy(city = v) }
    fun setAddress(v: String) = _ui.update { it.copy(address = v) }
    fun setTagline(v: String) = _ui.update { it.copy(tagline = v.take(100)) }
    fun setDescription(v: String) = _ui.update { it.copy(description = v.take(2000)) }

    fun pickAvatar(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(avatarUrl = url) } }
    fun pickBanner(uri: Uri) = upload(uri) { url -> _ui.update { it.copy(bannerUrl = url) } }

    private fun upload(uri: Uri, onUrl: (String) -> Unit) {
        _ui.update { it.copy(uploading = true, error = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(context, uri) }
            val url = bytes?.let { runCatching { uploadRepository.upload(it, "image.jpg", "image/jpeg").url }.getOrNull() }
            _ui.update {
                if (url != null) { onUrl(url); it.copy(uploading = false) }
                else it.copy(uploading = false, error = "Image upload failed.")
            }
        }
    }

    fun back() = _ui.update { if (it.step > 1) it.copy(step = it.step - 1, error = null) else it }

    /** Validate the current step, then advance or submit — mirrors iOS `advance()`. */
    fun advance() {
        val s = _ui.value
        _ui.update { it.copy(error = null) }
        when (s.step) {
            1 -> {
                if (s.name.isEmpty() || s.industry.isEmpty() || s.size.isEmpty()) {
                    _ui.update { it.copy(error = "Please fill in all required fields") }
                    return
                }
                _ui.update { it.copy(step = 2) }
            }
            2 -> {
                if (s.country.isEmpty() || s.city.isEmpty()) {
                    _ui.update { it.copy(error = "Please fill in all required fields") }
                    return
                }
                _ui.update { it.copy(step = 3) }
            }
            else -> {
                if (s.description.trim().isEmpty()) {
                    _ui.update { it.copy(error = "Please provide a company description") }
                    return
                }
                submit()
            }
        }
    }

    private fun submit() {
        val s = _ui.value
        if (s.isSubmitting) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val payload = CreateCompanyPayload(
                name = s.name,
                industry = s.industry.ifEmpty { null },
                size = s.size.ifEmpty { null },
                country = s.country.ifEmpty { null },
                city = s.city.ifEmpty { null },
                address = s.address.ifEmpty { null },
                tagline = s.tagline.ifEmpty { null },
                description = s.description,
                website = s.website.ifEmpty { null },
                avatar = s.avatarUrl,
                banner = s.bannerUrl,
            )
            runCatching { companyRepository.create(payload) }
                .onSuccess { company -> _ui.update { it.copy(isSubmitting = false, created = company) } }
                .onFailure { e -> _ui.update { it.copy(isSubmitting = false, error = e.message ?: "Couldn't create company") } }
        }
    }
}
