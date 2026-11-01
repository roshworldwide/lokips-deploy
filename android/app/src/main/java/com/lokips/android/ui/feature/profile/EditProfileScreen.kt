package com.lokips.android.ui.feature.profile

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType


/** Edit the signed-in user's profile — port of web `EditProfile.tsx`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditProfileScreen(
    onClose: () -> Unit,
    viewModel: EditProfileViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(viewModel::pickAvatar) }
    val bannerPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(viewModel::pickBanner) }

    EditProfileContent(
        ui = ui,
        onClose = onClose,
        onSave = { viewModel.save(onClose) },
        onPickAvatar = { avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        onPickBanner = { bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        onRemoveBanner = viewModel::removeBanner,
        onName = viewModel::setName,
        onBio = viewModel::setBio,
        onLocation = viewModel::setLocation,
        onWebsite = viewModel::setWebsite,
        onBirthday = viewModel::setBirthday,
        onSkills = viewModel::setSkills,
        onTagline = viewModel::setTagline,
        onIndustry = viewModel::setIndustry,
        onCompanyName = viewModel::setCompanyName,
        onDescription = viewModel::setDescription,
        onCompanySize = viewModel::setCompanySize,
        onEmail = viewModel::setEmail,
        onPhone = viewModel::setPhone,
        onCountry = viewModel::setCountry,
        onCity = viewModel::setCity,
        onAddress = viewModel::setAddress,
    )
}

/**
 * Stateless edit-profile form body. Takes an [EditProfileViewModel.UiState] plus
 * field-setter lambdas — zero VM/repo/launcher access — so it can be Roborazzi-rendered
 * with a mock, fully-populated state.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EditProfileContent(
    ui: EditProfileViewModel.UiState,
    onClose: () -> Unit = {},
    onSave: () -> Unit = {},
    onPickAvatar: () -> Unit = {},
    onPickBanner: () -> Unit = {},
    onRemoveBanner: () -> Unit = {},
    onName: (String) -> Unit = {},
    onBio: (String) -> Unit = {},
    onLocation: (String) -> Unit = {},
    onWebsite: (String) -> Unit = {},
    onBirthday: (String) -> Unit = {},
    onSkills: (String) -> Unit = {},
    onTagline: (String) -> Unit = {},
    onIndustry: (String) -> Unit = {},
    onCompanyName: (String) -> Unit = {},
    onDescription: (String) -> Unit = {},
    onCompanySize: (String) -> Unit = {},
    onEmail: (String) -> Unit = {},
    onPhone: (String) -> Unit = {},
    onCountry: (String) -> Unit = {},
    onCity: (String) -> Unit = {},
    onAddress: (String) -> Unit = {},
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Edit profile", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            // An X rather than the word "Cancel" (client 2026-08-16) — this is a
            // full-screen modal editor, and close-without-saving is what the
            // icon means everywhere else in the app.
            navigationIcon = {
                IconButton(onClick = onClose) {
                    Icon(Icons.Filled.Close, "Cancel editing", tint = colors.ink)
                }
            },
            actions = {
                // Saving spans two requests, so the button has to stay busy for
                // both — otherwise it re-enables mid-save and a second tap fires
                // the whole thing again.
                val busy = ui.isSubmitting
                Box(Modifier.padding(end = 16.dp).clickable(enabled = !busy && !ui.uploading) { onSave() }) {
                    if (busy) CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    else Text("Save", style = LokipsType.sans(15, FontWeight.Bold), color = colors.blue)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            // Banner + overlapping avatar, both tappable to change.
            Box(Modifier.fillMaxWidth().height(150.dp).clickable { onPickBanner() }) {
                if (!ui.bannerUrl.isNullOrBlank()) {
                    AsyncImage(ui.bannerUrl, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else {
                    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(colors.blue.copy(alpha = 0.25f), colors.blue.copy(alpha = 0.08f)))))
                }
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.18f)), Alignment.Center) {
                    if (ui.uploadingBanner) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(40.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.5f)), Alignment.Center) {
                                Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(22.dp))
                            }
                            // Banner remove (X) — clears the current banner. Mirrors web.
                            if (!ui.bannerUrl.isNullOrBlank()) {
                                Box(
                                    Modifier.size(40.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.5f))
                                        .clickable { onRemoveBanner() },
                                    Alignment.Center,
                                ) {
                                    Icon(Icons.Filled.Close, "Remove banner", tint = Color.White, modifier = Modifier.size(20.dp))
                                }
                            }
                        }
                    }
                }
                Box(Modifier.align(Alignment.BottomStart).offset(x = 16.dp, y = 48.dp).clickable { onPickAvatar() }) {
                    Box(Modifier.clip(CircleShape).border(4.dp, colors.background, CircleShape)) {
                        UserAvatar(ui.name, ui.avatarUrl, size = 96.dp)
                    }
                    Box(Modifier.size(96.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.3f)), Alignment.Center) {
                        if (ui.uploadingAvatar) {
                            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                        } else {
                            Icon(Icons.Filled.PhotoCamera, null, tint = Color.White, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
            Box(Modifier.height(52.dp))

            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                // Common fields (both account types).
                Labeled("Name", counter = "${ui.name.length}/50") {
                    LokipsTextField(ui.name, onName, placeholder = "Your name")
                    if (!ui.isCompany) ui.nameError?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
                }
                Labeled("Bio", counter = "${ui.bio.length}/160") { LokipsTextField(ui.bio, onBio, placeholder = "Tell us about yourself", singleLine = false) }
                Labeled("Location") { LokipsTextField(ui.location, onLocation, placeholder = "Where are you based?") }
                Labeled("Website") { LokipsTextField(ui.website, onWebsite, placeholder = "https://yourwebsite.com", keyboardType = KeyboardType.Uri) }

                if (!ui.isCompany) {
                    // Birthday (individual only).
                    Labeled("Birthday", helper = "This won't be shown publicly. It helps us show you relevant content and ads.") {
                        LokipsTextField(ui.birthday, onBirthday, placeholder = "YYYY-MM-DD", keyboardType = KeyboardType.Number)
                    }
                }

                if (ui.isCompany) {
                    CompanyForm(ui, onCompanyName, onTagline, onDescription, onIndustry, onCompanySize, onEmail, onPhone, onCountry, onCity, onAddress)
                } else {
                    // Skills (individual only).
                    Labeled("Skills", helper = "Add up to 5 skills that represent your expertise") {
                        LokipsTextField(ui.skills, onSkills, placeholder = "AI, Machine Learning, Python (comma separated)")
                    }
                }

                ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
            }
            Box(Modifier.height(32.dp))
        }
    }
}

/** Company-account field set. Mirrors the web `isCompany` branch. */
@Composable
private fun CompanyForm(
    ui: EditProfileViewModel.UiState,
    onCompanyName: (String) -> Unit,
    onTagline: (String) -> Unit,
    onDescription: (String) -> Unit,
    onIndustry: (String) -> Unit,
    onCompanySize: (String) -> Unit,
    onEmail: (String) -> Unit,
    onPhone: (String) -> Unit,
    onCountry: (String) -> Unit,
    onCity: (String) -> Unit,
    onAddress: (String) -> Unit,
) {
    Labeled("Company Name") {
        LokipsTextField(ui.companyName, onCompanyName, placeholder = "Your Company Name")
        ui.nameError?.let { Text(it, style = LokipsType.sans(13), color = LokipsTheme.colors.error) }
    }
    Labeled("Tagline") { LokipsTextField(ui.tagline, onTagline, placeholder = "A short tagline for your company") }
    Labeled("Description", counter = "${ui.description.length}/500") {
        LokipsTextField(ui.description, onDescription, placeholder = "Describe your company", singleLine = false)
    }
    Labeled("Industry") { LokipsTextField(ui.industry, onIndustry, placeholder = "Technology, Finance, etc.") }
    Labeled("Company Size") { LokipsTextField(ui.companySize, onCompanySize, placeholder = "1-10 employees, 11-50 employees, etc.") }
    Labeled("Company Email") { LokipsTextField(ui.email, onEmail, placeholder = "contact@company.com", keyboardType = KeyboardType.Email) }
    Labeled("Phone") { LokipsTextField(ui.phone, onPhone, placeholder = "+91 1234567890", keyboardType = KeyboardType.Phone) }
    Labeled("Country") { LokipsTextField(ui.country, onCountry, placeholder = "India") }
    Labeled("City") { LokipsTextField(ui.city, onCity, placeholder = "Mumbai") }
    Labeled("Address") { LokipsTextField(ui.address, onAddress, placeholder = "123 Street, Wadala, 400031") }
}

/** Searchable company field backed by the COMPANIES list with a "+ Add" option. */
@Composable
internal fun CompanyAutocompleteField(value: String, onSelect: (String) -> Unit) {
    val colors = LokipsTheme.colors
    var query by remember { mutableStateOf("") }
    var expanded by remember { mutableStateOf(false) }
    val text = if (expanded) query else value
    val filtered = remember(query) {
        if (query.isBlank()) COMPANIES.take(10)
        else COMPANIES.filter { it.contains(query, ignoreCase = true) }.take(10)
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Company Name", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        Box {
            LokipsTextField(
                value = text,
                onValueChange = { query = it; expanded = true },
                placeholder = "Search or type company name",
            )
            Icon(
                Icons.Filled.Search,
                null,
                tint = colors.muted,
                modifier = Modifier.align(Alignment.CenterEnd).padding(end = 12.dp).size(18.dp),
            )
            DropdownMenu(
                expanded = expanded && (filtered.isNotEmpty() || query.isNotBlank()),
                onDismissRequest = { expanded = false },
                modifier = Modifier.heightIn(max = 260.dp),
            ) {
                filtered.forEach { company ->
                    DropdownMenuItem(
                        text = { Text(company, style = LokipsType.sans(14), color = colors.ink) },
                        onClick = { onSelect(company); query = ""; expanded = false },
                    )
                }
                if (query.isNotBlank() && filtered.none { it.equals(query, ignoreCase = true) }) {
                    DropdownMenuItem(
                        text = { Text("+ Add \"$query\"", style = LokipsType.sans(14, FontWeight.Medium), color = colors.blue) },
                        onClick = { onSelect(query); query = ""; expanded = false },
                    )
                }
            }
        }
    }
}

/** Label + a tap-to-open single-select dropdown (web `<select>` equivalent). */
@Composable
internal fun SelectField(label: String, value: String, placeholder: String, options: List<String>, onSelect: (String) -> Unit) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        Box {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(colors.surface)
                    .border(1.dp, colors.border, RoundedCornerShape(10.dp))
                    .clickable { expanded = true }.padding(horizontal = 12.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    value.ifBlank { placeholder },
                    style = LokipsType.sans(15),
                    color = if (value.isBlank()) colors.muted else colors.ink,
                    modifier = Modifier.weight(1f),
                )
                Icon(Icons.Filled.ArrowDropDown, null, tint = colors.muted, modifier = Modifier.size(22.dp))
            }
            DropdownMenu(
                expanded = expanded,
                onDismissRequest = { expanded = false },
                modifier = Modifier.heightIn(max = 320.dp),
            ) {
                options.forEach { opt ->
                    DropdownMenuItem(
                        text = { Text(opt, style = LokipsType.sans(14), color = colors.ink) },
                        onClick = { onSelect(opt); expanded = false },
                    )
                }
            }
        }
    }
}

@Composable
private fun Labeled(label: String, counter: String? = null, helper: String? = null, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        content()
        if (counter != null) Text(counter, style = LokipsType.sans(12), color = colors.muted, textAlign = TextAlign.End, modifier = Modifier.fillMaxWidth())
        if (helper != null) Text(helper, style = LokipsType.sans(12), color = colors.muted)
    }
}

