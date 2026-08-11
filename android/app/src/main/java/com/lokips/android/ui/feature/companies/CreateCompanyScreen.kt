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
import androidx.compose.foundation.text.ClickableText
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.core.common.PhoneCountry
import com.lokips.android.data.model.Company
import com.lokips.android.data.model.CreateCompanyPayload
import com.lokips.android.data.model.UpdateProfilePayload
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.AuthRepository
import com.lokips.android.data.repository.CompanyRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.CountryCodePickerButton
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.core.common.LegalLinks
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

/** Full country catalog — mirrors `src/data/countries.ts` (source of truth). */
private val COUNTRIES = listOf(
    "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda",
    "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain",
    "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan",
    "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria",
    "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon", "Canada",
    "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros",
    "Congo", "Costa Rica", "Croatia", "Cuba", "Cyprus", "Czech Republic", "Denmark",
    "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador",
    "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji",
    "Finland", "France", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece",
    "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras",
    "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel",
    "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kosovo",
    "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya",
    "Liechtenstein", "Lithuania", "Luxembourg", "Madagascar", "Malawi", "Malaysia",
    "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico",
    "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique",
    "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua",
    "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan",
    "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines",
    "Poland", "Portugal", "Qatar", "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis",
    "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino",
    "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles",
    "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia",
    "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan",
    "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania",
    "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia",
    "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates",
    "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City",
    "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe",
)

/** Free (personal) email providers rejected for company admin accounts — mirrors web. */
private val FREE_EMAIL_PROVIDERS = setOf(
    "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com",
    "aol.com", "icloud.com", "mail.com", "protonmail.com", "zoho.com",
    "yandex.com", "gmx.com",
)

/**
 * Create-company wizard — full port of the web `CreateCompany` account signup.
 * Five steps mirror the web: Basic Information → Contact & Location → About Your
 * Company → Account Credentials → Email Verification. The final step signs up a
 * `company`-type account, verifies the emailed code, then creates the company
 * profile. On success [onCreated] fires with the new company.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateCompanyScreen(
    onBack: () -> Unit,
    onCreated: (Company) -> Unit,
    onOpenTerms: () -> Unit = {},
    onOpenPrivacy: () -> Unit = {},
    vm: CreateCompanyViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.created) {
        ui.created?.let { toast.show("Company created", Icons.Filled.Check, colors.success); onCreated(it) }
    }
    LaunchedEffect(ui.infoMessage) {
        ui.infoMessage?.let { toast.show(it); vm.clearInfo() }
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

        CreateCompanyContent(
            ui = ui,
            onName = vm::setName,
            onUsername = vm::setUsername,
            onIndustry = vm::setIndustry,
            onSize = vm::setSize,
            onWebsite = vm::setWebsite,
            onEmail = vm::setEmail,
            onPhoneCode = vm::setPhoneCode,
            onPhone = vm::setPhone,
            onCountry = vm::setCountry,
            onCity = vm::setCity,
            onAddress = vm::setAddress,
            onTagline = vm::setTagline,
            onDescription = vm::setDescription,
            onAdminEmail = vm::setAdminEmail,
            onPassword = vm::setPassword,
            onConfirmPassword = vm::setConfirmPassword,
            onToggleShowPassword = vm::toggleShowPassword,
            onToggleShowConfirmPassword = vm::toggleShowConfirmPassword,
            onVerificationCode = vm::setVerificationCode,
            onResend = vm::resendCode,
            onPickAvatar = {
                avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onPickBanner = {
                bannerPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onOpenTerms = onOpenTerms,
            onOpenPrivacy = onOpenPrivacy,
            onAdvance = vm::advance,
        )
    }
}

/**
 * Stateless create-company wizard body. Takes a [CreateCompanyViewModel.UiState]
 * (the driver for which step renders) plus field-setter / navigation lambdas —
 * zero VM/repo/launcher access — so any step can be Roborazzi-rendered with a
 * mock, populated state. Media picking is delegated via [onPickAvatar] /
 * [onPickBanner]; step advancement via [onAdvance].
 */
@Composable
internal fun CreateCompanyContent(
    ui: CreateCompanyViewModel.UiState,
    onName: (String) -> Unit = {},
    onUsername: (String) -> Unit = {},
    onIndustry: (String) -> Unit = {},
    onSize: (String) -> Unit = {},
    onWebsite: (String) -> Unit = {},
    onEmail: (String) -> Unit = {},
    onPhoneCode: (PhoneCountry) -> Unit = {},
    onPhone: (String) -> Unit = {},
    onCountry: (String) -> Unit = {},
    onCity: (String) -> Unit = {},
    onAddress: (String) -> Unit = {},
    onTagline: (String) -> Unit = {},
    onDescription: (String) -> Unit = {},
    onAdminEmail: (String) -> Unit = {},
    onPassword: (String) -> Unit = {},
    onConfirmPassword: (String) -> Unit = {},
    onToggleShowPassword: () -> Unit = {},
    onToggleShowConfirmPassword: () -> Unit = {},
    onVerificationCode: (String) -> Unit = {},
    onResend: () -> Unit = {},
    onPickAvatar: () -> Unit = {},
    onPickBanner: () -> Unit = {},
    onOpenTerms: () -> Unit = {},
    onOpenPrivacy: () -> Unit = {},
    onAdvance: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Header(step = ui.step, totalSteps = TOTAL_STEPS, stepLabel = ui.stepLabel)

        // Banner + overlapping avatar, both tappable to upload (step 1 branding).
        if (ui.step == 1) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(120.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable { onPickBanner() },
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
                        .clickable { onPickAvatar() },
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
        }

        when (ui.step) {
            1 -> Step1(ui, onName, onUsername, onIndustry, onSize)
            2 -> Step2(ui, onWebsite, onEmail, onPhoneCode, onPhone, onCountry, onCity, onAddress)
            3 -> Step3(ui, onTagline, onDescription)
            4 -> Step4(ui, onAdminEmail, onPassword, onConfirmPassword, onToggleShowPassword, onToggleShowConfirmPassword, onOpenTerms, onOpenPrivacy)
            else -> Step5(ui, onVerificationCode, onResend)
        }

        ui.error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }

        val buttonText = when {
            // OTP already succeeded — the button now retries ONLY the company
            // create (+ profile mirror); the code is never re-submitted.
            ui.step == 5 && ui.sessionReady ->
                if (ui.isVerifying) "Creating Company..." else "Retry"
            ui.step == 4 -> "Continue to Verification"
            ui.step == 5 -> if (ui.isVerifying) "Creating Account..." else "Verify & Create Account"
            else -> "Next"
        }
        val buttonEnabled = when (ui.step) {
            5 -> !ui.isVerifying && (ui.sessionReady || ui.verificationCode.length == 6)
            else -> !ui.isSubmitting && !ui.uploading
        }
        LokipsPillButton(
            text = buttonText,
            onClick = onAdvance,
            kind = PillKind.FILLED,
            enabled = buttonEnabled,
        )
        Box(Modifier.height(12.dp))
    }
}

private const val TOTAL_STEPS = 5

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
private fun Step1(
    ui: CreateCompanyViewModel.UiState,
    onName: (String) -> Unit,
    onUsername: (String) -> Unit,
    onIndustry: (String) -> Unit,
    onSize: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        LabeledField("Company Name *") {
            LokipsTextField(ui.name, onName, placeholder = "Enter your company name", imeAction = ImeAction.Next)
        }
        LabeledField("Company User ID *") {
            LokipsTextField(ui.username, onUsername, placeholder = "companyuserid", imeAction = ImeAction.Next)
            Text(
                "Unique user ID for your company. Only lowercase letters, numbers, and underscores. Cannot be changed later.",
                style = LokipsType.sans(12),
                color = colors.muted,
            )
        }
        MenuField("Industry *", ui.industry, INDUSTRIES, "Select industry", onIndustry)
        MenuField("Company Size *", ui.size, SIZES, "Select company size", onSize)
    }
}

@Composable
private fun Step2(
    ui: CreateCompanyViewModel.UiState,
    onWebsite: (String) -> Unit,
    onEmail: (String) -> Unit,
    onPhoneCode: (PhoneCountry) -> Unit,
    onPhone: (String) -> Unit,
    onCountry: (String) -> Unit,
    onCity: (String) -> Unit,
    onAddress: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        LabeledField("Website") {
            LokipsTextField(
                ui.website, onWebsite,
                placeholder = "https://www.example.com",
                keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next,
            )
        }
        LabeledField("Company Email *") {
            LokipsTextField(
                ui.email, onEmail,
                placeholder = "contact@company.com",
                keyboardType = KeyboardType.Email, imeAction = ImeAction.Next,
            )
        }
        LabeledField("Phone Number") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                CountryCodePickerButton(country = ui.phoneCode, onSelect = onPhoneCode)
                LokipsTextField(
                    ui.phone, onPhone,
                    placeholder = "1234567890",
                    keyboardType = KeyboardType.Phone, imeAction = ImeAction.Next,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        MenuField("Country *", ui.country, COUNTRIES, "India", onCountry)
        LabeledField("City *") {
            LokipsTextField(ui.city, onCity, placeholder = "Mumbai", imeAction = ImeAction.Next)
        }
        LabeledField("Address") {
            LokipsTextField(ui.address, onAddress, placeholder = "123 Street, Wadala, 400031")
        }
    }
}

@Composable
private fun Step3(
    ui: CreateCompanyViewModel.UiState,
    onTagline: (String) -> Unit,
    onDescription: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        LabeledField("Tagline") {
            LokipsTextField(
                ui.tagline, onTagline,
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
                ui.description, onDescription,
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

@Composable
private fun Step4(
    ui: CreateCompanyViewModel.UiState,
    onAdminEmail: (String) -> Unit,
    onPassword: (String) -> Unit,
    onConfirmPassword: (String) -> Unit,
    onToggleShowPassword: () -> Unit,
    onToggleShowConfirmPassword: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Account Credentials", style = LokipsType.sans(20, FontWeight.SemiBold), color = colors.ink)
            Text("Create login credentials for your company account", style = LokipsType.sans(14), color = colors.muted)
        }

        LabeledField("Admin Email (Business Email) *") {
            LokipsTextField(
                ui.adminEmail, onAdminEmail,
                placeholder = "admin@yourcompany.com",
                keyboardType = KeyboardType.Email, imeAction = ImeAction.Next,
            )
            Text(
                "Use your business email. Personal emails (Gmail, Yahoo, etc.) are not allowed.",
                style = LokipsType.sans(12),
                color = colors.muted,
            )
        }

        LabeledField("Password *") {
            PasswordField(
                value = ui.password,
                onValueChange = onPassword,
                visible = ui.showPassword,
                onToggle = onToggleShowPassword,
                placeholder = "Enter password",
            )
            Text("Minimum 8 characters", style = LokipsType.sans(12), color = colors.muted)
        }

        LabeledField("Confirm Password *") {
            PasswordField(
                value = ui.confirmPassword,
                onValueChange = onConfirmPassword,
                visible = ui.showConfirmPassword,
                onToggle = onToggleShowConfirmPassword,
                placeholder = "Confirm password",
            )
            if (ui.confirmPassword.isNotEmpty() && ui.password != ui.confirmPassword) {
                Text("✕ Passwords do not match", style = LokipsType.sans(12), color = colors.error)
            } else if (ui.confirmPassword.isNotEmpty() && ui.password == ui.confirmPassword) {
                Text("✓ Passwords match", style = LokipsType.sans(12), color = colors.success)
            }
        }

        // Terms / Privacy agreement box.
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(colors.hover)
                .border(1.dp, colors.border, RoundedCornerShape(10.dp))
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(Icons.Filled.CheckCircle, null, tint = colors.blue, modifier = Modifier.size(20.dp))
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Review your information", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                val legalUriHandler = androidx.compose.ui.platform.LocalUriHandler.current
                val agreement = buildAnnotatedString {
                    withStyle(SpanStyle(color = colors.muted)) { append("By creating a company account, you agree to our ") }
                    pushStringAnnotation("terms", "terms")
                    withStyle(SpanStyle(color = colors.blue, fontWeight = FontWeight.Medium)) { append("Terms of Service") }
                    pop()
                    withStyle(SpanStyle(color = colors.muted)) { append(" and ") }
                    pushStringAnnotation("privacy", "privacy")
                    withStyle(SpanStyle(color = colors.blue, fontWeight = FontWeight.Medium)) { append("Privacy Policy") }
                    pop()
                    withStyle(SpanStyle(color = colors.muted)) { append(".") }
                }
                ClickableText(
                    text = agreement,
                    style = LokipsType.sans(13),
                ) { offset ->
                    // Open the document directly. The onOpenTerms/onOpenPrivacy
                    // callbacks default to no-ops and no caller ever supplied
                    // them, so both links silently did nothing
                    // (client 2026-08-10).
                    agreement.getStringAnnotations("terms", offset, offset).firstOrNull()?.let {
                        onOpenTerms(); legalUriHandler.openUri(LegalLinks.TERMS)
                    }
                    agreement.getStringAnnotations("privacy", offset, offset).firstOrNull()?.let {
                        onOpenPrivacy(); legalUriHandler.openUri(LegalLinks.PRIVACY)
                    }
                }
            }
        }
    }
}

@Composable
private fun Step5(
    ui: CreateCompanyViewModel.UiState,
    onVerificationCode: (String) -> Unit,
    onResend: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier.size(64.dp).clip(CircleShape).background(colors.blue.copy(alpha = 0.1f)),
                Alignment.Center,
            ) {
                Icon(Icons.Filled.VerifiedUser, null, tint = colors.blue, modifier = Modifier.size(30.dp))
            }
            Text("Verify Your Email", style = LokipsType.sans(20, FontWeight.SemiBold), color = colors.ink)
            Text(
                "A 6-digit verification code has been sent to ${ui.adminEmail}. Enter it below to complete your company account setup.",
                style = LokipsType.sans(14),
                color = colors.muted,
                textAlign = TextAlign.Center,
            )
        }

        if (ui.sessionReady) {
            // Code already confirmed (account + session exist) — no re-entry, no
            // resend. Any error below is about the company create, not the OTP.
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Filled.CheckCircle, null, tint = colors.success, modifier = Modifier.size(16.dp))
                Text(
                    "Email verified — your account is ready.",
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = colors.success,
                )
            }
        } else {
            LabeledField("Verification Code *") {
                LokipsTextField(
                    ui.verificationCode, onVerificationCode,
                    placeholder = "Enter 6-digit code",
                    keyboardType = KeyboardType.Number,
                )
                ui.verificationError?.let { Text(it, style = LokipsType.sans(12), color = colors.error) }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Didn't receive the code?", style = LokipsType.sans(12), color = colors.muted)
                    Text(
                        "Resend",
                        style = LokipsType.sans(12, FontWeight.Medium),
                        color = colors.blue,
                        modifier = Modifier.clickable { onResend() },
                    )
                }
            }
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

/** Password field with a show/hide eye toggle — mirrors the web credentials step. */
@Composable
private fun PasswordField(
    value: String,
    onValueChange: (String) -> Unit,
    visible: Boolean,
    onToggle: () -> Unit,
    placeholder: String,
) {
    val colors = LokipsTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        LokipsTextField(
            value = value,
            onValueChange = onValueChange,
            placeholder = placeholder,
            isSecure = !visible,
            keyboardType = if (visible) KeyboardType.Text else KeyboardType.Password,
            imeAction = ImeAction.Next,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onToggle) {
            Icon(
                if (visible) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                if (visible) "Hide password" else "Show password",
                tint = colors.muted,
            )
        }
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
    private val authRepository: AuthRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val step: Int = 1,
        // Step 1
        val name: String = "",
        val username: String = "",
        val industry: String = "",
        val size: String = "",
        // Step 2
        val website: String = "",
        val email: String = "",
        val phoneCode: PhoneCountry = PhoneCountry.india,
        val phone: String = "",
        val country: String = "India",
        val city: String = "",
        val address: String = "",
        // Step 3
        val tagline: String = "",
        val description: String = "",
        // Step 4 — credentials
        val adminEmail: String = "",
        val password: String = "",
        val confirmPassword: String = "",
        val showPassword: Boolean = false,
        val showConfirmPassword: Boolean = false,
        // Step 5 — email verification
        val verificationCode: String = "",
        val verificationError: String? = null,
        val isVerifying: Boolean = false,
        /**
         * True once the OTP confirm has SUCCEEDED (account + session exist).
         * From then on the code is never re-run: a company-create failure is its
         * own error state and the button retries ONLY the create + profile
         * mirror (port of the web `sessionReady` flag). Without this, a 400 from
         * `POST /companies` surfaced at the OTP step and looked like a wrong
         * code even though verification had succeeded.
         */
        val sessionReady: Boolean = false,
        // Media
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val infoMessage: String? = null,
        val created: Company? = null,
    ) {
        val stepLabel: String
            get() = when (step) {
                1 -> "Basic Information"
                2 -> "Contact & Location"
                3 -> "About Your Company"
                4 -> "Account Credentials"
                else -> "Email Verification"
            }
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun setName(v: String) = _ui.update { it.copy(name = v) }
    fun setUsername(v: String) =
        _ui.update { it.copy(username = v.lowercase().filter { c -> c.isDigit() || c in 'a'..'z' || c == '_' }.take(30)) }
    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setSize(v: String) = _ui.update { it.copy(size = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v) }
    fun setEmail(v: String) = _ui.update { it.copy(email = v) }
    fun setPhoneCode(v: PhoneCountry) = _ui.update { it.copy(phoneCode = v) }
    fun setPhone(v: String) = _ui.update { it.copy(phone = v.filter { c -> c.isDigit() }.take(15)) }
    fun setCountry(v: String) = _ui.update { it.copy(country = v) }
    fun setCity(v: String) = _ui.update { it.copy(city = v) }
    fun setAddress(v: String) = _ui.update { it.copy(address = v) }
    fun setTagline(v: String) = _ui.update { it.copy(tagline = v.take(100)) }
    fun setDescription(v: String) = _ui.update { it.copy(description = v.take(2000)) }
    fun setAdminEmail(v: String) = _ui.update { it.copy(adminEmail = v) }
    fun setPassword(v: String) = _ui.update { it.copy(password = v) }
    fun setConfirmPassword(v: String) = _ui.update { it.copy(confirmPassword = v) }
    fun toggleShowPassword() = _ui.update { it.copy(showPassword = !it.showPassword) }
    fun toggleShowConfirmPassword() = _ui.update { it.copy(showConfirmPassword = !it.showConfirmPassword) }
    fun setVerificationCode(v: String) =
        _ui.update { it.copy(verificationCode = v.filter { c -> c.isDigit() }.take(6), verificationError = null) }
    fun clearInfo() = _ui.update { it.copy(infoMessage = null) }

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

    /** Validate the current step, then advance / verify / submit — mirrors the web flow. */
    fun advance() {
        val s = _ui.value
        _ui.update { it.copy(error = null) }
        when (s.step) {
            1 -> {
                if (s.name.isBlank() || s.username.isBlank() || s.industry.isEmpty() || s.size.isEmpty()) {
                    err("Please fill in all required fields"); return
                }
                if (s.username.length < 3) {
                    err("Company User ID must be at least 3 characters long"); return
                }
                if (!Regex("^[a-z0-9_]+$").matches(s.username)) {
                    err("Company User ID can only contain lowercase letters, numbers, and underscores"); return
                }
                _ui.update { it.copy(step = 2) }
            }
            2 -> {
                if (s.email.isBlank() || s.country.isBlank() || s.city.isBlank()) {
                    err("Please fill in all required fields"); return
                }
                _ui.update { it.copy(step = 3) }
            }
            3 -> {
                if (s.description.isBlank()) {
                    err("Please provide a company description"); return
                }
                _ui.update { it.copy(step = 4) }
            }
            4 -> sendVerification()
            else -> submit()
        }
    }

    /**
     * Step 4 → 5: validate credentials, start the signup, advance.
     *
     * Mirrors the web `CreateCompany.handleContinueToVerification`: for a signed-
     * OUT visitor, `POST /auth/signup` itself reserves the company account AND
     * emails THE one verification code — requesting a second code here (the old
     * behaviour) generated a second email that invalidated the first, so the code
     * the user typed at step 5 never matched. Only an already-signed-in user
     * (creating a company from inside the app) goes through the plain
     * `email-verify/request` re-verification instead.
     */
    private fun sendVerification() {
        val s = _ui.value
        if (s.adminEmail.isBlank() || s.password.isBlank() || s.confirmPassword.isBlank()) {
            err("Please fill in all required fields"); return
        }
        if (!Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$").matches(s.adminEmail)) {
            err("Please enter a valid email address"); return
        }
        val domain = s.adminEmail.substringAfter('@', "").lowercase()
        if (domain.isNotEmpty() && domain in FREE_EMAIL_PROVIDERS) {
            err("Invalid Email\n\nPlease use a business email address. Personal email providers (Gmail, Yahoo, Outlook, etc.) are not allowed for company accounts.")
            return
        }
        if (s.password != s.confirmPassword) {
            err("Passwords do not match. Please make sure both passwords are identical."); return
        }
        if (s.password.length < 8) {
            err("Password must be at least 8 characters long"); return
        }
        if (s.isSubmitting) return
        val target = s.adminEmail.ifBlank { s.email }
        _ui.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            val failure: String? = if (sessionManager.isSignedIn) {
                // Signed-in owner adding a company: just (re)verify the address.
                runCatching { authRepository.requestEmailVerification(target) }
                    .exceptionOrNull()?.let { it.message ?: "Could not send verification code" }
            } else {
                // Signed-out signup: this reserves the account and sends THE code.
                // Nothing exists server-side until the confirm at step 5.
                sessionManager.signUp(
                    name = s.name,
                    username = s.username.lowercase(),
                    email = target,
                    password = s.password,
                    type = UserType.COMPANY,
                )
                sessionManager.lastError.value?.let { it.message ?: "Couldn't start signup" }
            }
            _ui.update {
                if (failure != null) {
                    it.copy(isSubmitting = false, error = failure)
                } else {
                    it.copy(
                        isSubmitting = false,
                        step = 5,
                        verificationCode = "",
                        verificationError = null,
                        infoMessage = "Verification code sent to $target",
                    )
                }
            }
        }
    }

    fun resendCode() {
        val s = _ui.value
        val target = s.adminEmail.ifBlank { s.email }
        viewModelScope.launch {
            runCatching { authRepository.requestEmailVerification(target) }
            _ui.update { it.copy(infoMessage = "Code resent to ${s.adminEmail}") }
        }
    }

    /**
     * Step 5: confirm the emailed code (this is what CREATES the reserved account
     * and returns its first session), then create the company profile. The signup
     * itself already happened at step 4 → 5 ([sendVerification]) — running it
     * again here (the old behaviour) triggered a SECOND verification email that
     * invalidated the code the user had just typed.
     *
     * Error attribution is strict: once the OTP confirm succeeds
     * ([UiState.sessionReady]) it is NEVER re-run — a failing company create is
     * shown as its own error with the button turning into "Retry", which retries
     * only the create + profile mirror. Previously the create's 400 (e.g. a
     * scheme-less website URL) surfaced as if the code were wrong, and backing
     * out left an account with no company profile.
     */
    private fun submit() {
        val s = _ui.value
        if (!s.sessionReady && s.verificationCode.isBlank()) {
            _ui.update { it.copy(verificationError = "Please enter the verification code.") }
            return
        }
        if (s.isVerifying) return
        viewModelScope.launch {
            _ui.update { it.copy(isVerifying = true, error = null, verificationError = null) }
            val adminEmail = s.adminEmail.ifBlank { s.email }

            if (!_ui.value.sessionReady) {
                val wasSignedIn = sessionManager.isSignedIn

                // Verify the emailed code. For a pending signup this CREATES the
                // account and hands back the token, so it must go through
                // SessionManager — the company-profile call below is authenticated
                // with the session it persists.
                val confirmed = runCatching {
                    sessionManager.confirmEmailOtp(s.verificationCode.trim(), adminEmail)
                }
                if (confirmed.isFailure) {
                    _ui.update {
                        it.copy(
                            isVerifying = false,
                            verificationError = confirmed.exceptionOrNull()?.message
                                ?: "Incorrect verification code. Please try again.",
                        )
                    }
                    return@launch
                }
                // Session established. Remember whether the wizard created it
                // (fresh signup → mirror onto the user profile below).
                mirrorProfileOnCreate = !wasSignedIn
                _ui.update { it.copy(sessionReady = true) }
            }

            // Create the company profile. The website is normalized (trimmed +
            // https:// prepended when scheme-less) because the backend validates
            // `z.string().url()` — raw "mycompany.com" input 400'd here.
            val website = normalizeWebsite(s.website)
            val payload = CreateCompanyPayload(
                name = s.name,
                industry = s.industry.ifEmpty { null },
                size = s.size.ifEmpty { null },
                country = s.country.ifEmpty { null },
                city = s.city.ifEmpty { null },
                address = s.address.ifEmpty { null },
                contactEmail = s.email.ifEmpty { null },
                tagline = s.tagline.ifEmpty { null },
                description = s.description,
                website = website,
                avatar = s.avatarUrl,
                banner = s.bannerUrl,
            )
            val company = runCatching { companyRepository.create(payload) }
            if (company.isFailure) {
                val reason = company.exceptionOrNull()?.message ?: "Something went wrong"
                _ui.update {
                    it.copy(
                        isVerifying = false,
                        error = "Your account was created and the email verified, but the " +
                            "company profile couldn't be saved: $reason. Tap Retry to try again.",
                    )
                }
                return@launch
            }

            // Mirror the company details onto the brand-new account's USER
            // profile too: Edit Profile reads description/industry/companySize/
            // phone/country/city/website/tagline from `me` (PATCH /users/me),
            // not from the companies entity — without this the profile shows up
            // empty even though the company row was created. Only for a fresh
            // company signup; an existing signed-in user's own profile must not
            // be overwritten. Best-effort with one retry; the company entity
            // above already holds the data either way.
            if (mirrorProfileOnCreate) {
                val profile = UpdateProfilePayload(
                    description = s.description.ifEmpty { null },
                    industry = s.industry.ifEmpty { null },
                    companySize = s.size.ifEmpty { null },
                    tagline = s.tagline.ifEmpty { null },
                    country = s.country.ifEmpty { null },
                    city = s.city.ifEmpty { null },
                    address = s.address.ifEmpty { null },
                    website = website,
                    phone = s.phone.ifEmpty { null }?.let { "${s.phoneCode.dialCode}$it" },
                    avatar = s.avatarUrl,
                    banner = s.bannerUrl,
                )
                if (!sessionManager.updateProfile(profile)) sessionManager.updateProfile(profile)
            }

            _ui.update { it.copy(isVerifying = false, created = company.getOrNull()) }
        }
    }

    /**
     * Whether the successful OTP confirm created the session (fresh signup) —
     * gates the user-profile mirror on create/retry. Held outside UiState so a
     * Retry after process-alive recomposition keeps the original answer.
     */
    private var mirrorProfileOnCreate = false

    private fun err(m: String) = _ui.update { it.copy(error = m) }

    private companion object {
        /**
         * Trim, and prepend `https://` when the user typed a scheme-less address
         * ("mycompany.com") — the backend rejects non-URLs with a 400 that used
         * to masquerade as an OTP failure. Empty input → null (field omitted).
         */
        fun normalizeWebsite(raw: String): String? {
            val trimmed = raw.trim()
            if (trimmed.isEmpty()) return null
            val hasScheme = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://").containsMatchIn(trimmed)
            return if (hasScheme) trimmed else "https://$trimmed"
        }
    }
}
