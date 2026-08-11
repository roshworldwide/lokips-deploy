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
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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

/** Purple used for the Hiring badge, matching web (#7C3AED). */
private val HiringPurple = Color(0xFF7C3AED)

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
        onCurrentRole = viewModel::setCurrentRole,
        onCompany = viewModel::setCompany,
        onIndustry = viewModel::setIndustry,
        onExperience = viewModel::setExperience,
        onEducation = viewModel::setEducation,
        onPortfolio = viewModel::setPortfolio,
        onAchievements = viewModel::setAchievements,
        onAddCertification = viewModel::addCertification,
        onRemoveCertification = viewModel::removeCertification,
        onOpenToWork = viewModel::setOpenToWork,
        onHiring = viewModel::setHiring,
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
    onCurrentRole: (String) -> Unit = {},
    onCompany: (String) -> Unit = {},
    onIndustry: (String) -> Unit = {},
    onExperience: (String) -> Unit = {},
    onEducation: (String) -> Unit = {},
    onPortfolio: (String) -> Unit = {},
    onAchievements: (String) -> Unit = {},
    onAddCertification: (String) -> Unit = {},
    onRemoveCertification: (Int) -> Unit = {},
    onOpenToWork: (Boolean) -> Unit = {},
    onHiring: (Boolean) -> Unit = {},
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
            navigationIcon = { IconButton(onClick = onClose) { Text("Cancel", style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(start = 8.dp)) } },
            actions = {
                Box(Modifier.padding(end = 16.dp).clickable(enabled = !ui.isSubmitting && !ui.uploading) { onSave() }) {
                    if (ui.isSubmitting) CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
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
                Labeled("Name", counter = "${ui.name.length}/50") { LokipsTextField(ui.name, onName, placeholder = "Your name") }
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
                    CompanyForm(ui, onCompanyName, onTagline, onDescription, onIndustry, onCompanySize, onEmail, onPhone, onCountry, onCity, onAddress, onHiring)
                } else {
                    // Skills (individual only).
                    Labeled("Skills", helper = "Add up to 5 skills that represent your expertise") {
                        LokipsTextField(ui.skills, onSkills, placeholder = "AI, Machine Learning, Python (comma separated)")
                    }
                    ProfessionalDetails(ui, onCurrentRole, onCompany, onIndustry, onExperience, onEducation, onPortfolio, onAchievements, onAddCertification, onRemoveCertification, onOpenToWork, onHiring)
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
    onHiring: (Boolean) -> Unit,
) {
    Labeled("Company Name") { LokipsTextField(ui.companyName, onCompanyName, placeholder = "Your Company Name") }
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

    // Hiring toggle (company).
    Box(Modifier.fillMaxWidth().lokipsCard()) {
        ToggleRow(
            label = "Hiring?",
            subtitle = "Shows a purple badge on your profile",
            checked = ui.isHiring,
            onChange = onHiring,
            trackColor = HiringPurple,
        )
    }
}

/** Individual "💼 Professional Details (Optional)" card. */
@Composable
private fun ProfessionalDetails(
    ui: EditProfileViewModel.UiState,
    onCurrentRole: (String) -> Unit,
    onCompany: (String) -> Unit,
    onIndustry: (String) -> Unit,
    onExperience: (String) -> Unit,
    onEducation: (String) -> Unit,
    onPortfolio: (String) -> Unit,
    onAchievements: (String) -> Unit,
    onAddCertification: (String) -> Unit,
    onRemoveCertification: (Int) -> Unit,
    onOpenToWork: (Boolean) -> Unit,
    onHiring: (Boolean) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxWidth().lokipsCard(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("💼", style = LokipsType.sans(20))
            Text("Professional Details", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
            Text("(Optional)", style = LokipsType.sans(12), color = colors.muted)
        }

        Labeled("Current Role / Title") { LokipsTextField(ui.currentRole, onCurrentRole, placeholder = "e.g. Senior AI Engineer") }

        // Company Name with search/autocomplete + "+ Add" option.
        CompanyAutocompleteField(
            value = ui.professionalCompany,
            onSelect = onCompany,
        )

        // Industry dropdown (individual).
        SelectField(
            label = "Industry",
            value = ui.industry,
            placeholder = "Select Industry",
            options = INDUSTRIES,
            onSelect = onIndustry,
        )

        // Years of Experience dropdown.
        SelectField(
            label = "Years of Experience",
            value = ui.experience,
            placeholder = "Select Experience",
            options = EXPERIENCE_RANGES,
            onSelect = onExperience,
        )

        Labeled("Education") { LokipsTextField(ui.education, onEducation, placeholder = "e.g. B.Tech in Computer Science, IIT Delhi") }
        Labeled("Portfolio / Personal Website") { LokipsTextField(ui.portfolio, onPortfolio, placeholder = "https://yourname.dev", keyboardType = KeyboardType.Uri) }

        CertificationsSection(ui, onAddCertification, onRemoveCertification)

        Labeled("Achievements / Awards", helper = "One per line") {
            LokipsTextField(
                ui.achievements,
                onAchievements,
                placeholder = "e.g. Forbes 30 Under 30\nWinner - TechCrunch Hackathon 2025",
                singleLine = false,
            )
        }

        ToggleRow(
            label = "Open to Work",
            subtitle = "Shows a green badge on your profile",
            checked = ui.openToWork,
            onChange = onOpenToWork,
            trackColor = colors.success,
        )
        ToggleRow(
            label = "Hiring",
            subtitle = "Shows a purple badge on your profile",
            checked = ui.isHiring,
            onChange = onHiring,
            trackColor = HiringPurple,
        )
    }
}

/** Certifications list + name field + "Upload PDF". */
@Composable
private fun CertificationsSection(
    ui: EditProfileViewModel.UiState,
    onAddCertification: (String) -> Unit,
    onRemoveCertification: (Int) -> Unit,
) {
    val colors = LokipsTheme.colors
    var certName by remember { mutableStateOf("") }
    val pdfPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            onAddCertification(certName.ifBlank { "Certificate" })
            certName = ""
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Certifications", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
        ui.certifications.forEachIndexed { idx, cert ->
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).border(1.dp, colors.border, RoundedCornerShape(10.dp)).padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Filled.Description, null, tint = colors.blue, modifier = Modifier.size(20.dp))
                Column(Modifier.weight(1f)) {
                    Text(cert.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                    Text(if (cert.file.isNotBlank()) "PDF uploaded" else "No file", style = LokipsType.sans(12), color = colors.muted)
                }
                IconButton(onClick = { onRemoveCertification(idx) }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Filled.Delete, "Delete certification", tint = colors.error, modifier = Modifier.size(18.dp))
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { LokipsTextField(certName, { certName = it }, placeholder = "Certificate name") }
            Row(
                Modifier.clip(RoundedCornerShape(10.dp)).border(1.dp, colors.border, RoundedCornerShape(10.dp))
                    .clickable { pdfPicker.launch("application/pdf") }.padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Filled.UploadFile, null, tint = colors.ink, modifier = Modifier.size(16.dp))
                Text("Upload PDF", style = LokipsType.sans(13, FontWeight.Medium), color = colors.ink)
            }
        }
        Text("Add certificate name and upload PDF (max 5MB)", style = LokipsType.sans(12), color = colors.muted)
    }
}

/** Searchable company field backed by the COMPANIES list with a "+ Add" option. */
@Composable
private fun CompanyAutocompleteField(value: String, onSelect: (String) -> Unit) {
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
private fun SelectField(label: String, value: String, placeholder: String, options: List<String>, onSelect: (String) -> Unit) {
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

@Composable
private fun ToggleRow(
    label: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
    subtitle: String? = null,
    trackColor: Color = LokipsTheme.colors.blue,
) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label, style = LokipsType.sans(16, FontWeight.Medium), color = colors.ink)
            if (subtitle != null) Text(subtitle, style = LokipsType.sans(12), color = colors.muted)
        }
        Switch(checked = checked, onCheckedChange = onChange, colors = SwitchDefaults.colors(checkedTrackColor = trackColor, checkedThumbColor = Color.White))
    }
}
