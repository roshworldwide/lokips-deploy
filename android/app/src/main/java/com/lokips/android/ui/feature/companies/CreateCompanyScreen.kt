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
import com.lokips.android.store.CompanyWizardDraft
import com.lokips.android.store.CompanyWizardDraftStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.feature.auth.UsernameStatus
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject
import com.lokips.android.core.auth.PasswordPolicy

private val INDUSTRIES = listOf(
    "Technology", "Finance", "Healthcare", "Education", "Manufacturing",
    "Retail", "Real Estate", "Consulting", "Marketing & Advertising", "Media & Entertainment",
    "Transportation", "Energy", "Agriculture", "Construction", "Hospitality", "Other",
)

private val SIZES = listOf(
    "1-10 employees", "11-50 employees", "51-200 employees", "201-500 employees",
    "501-1000 employees", "1001-5000 employees", "5001-10000 employees", "10000+ employees",
)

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

private val FREE_EMAIL_PROVIDERS = setOf(
    "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com",
    "aol.com", "icloud.com", "mail.com", "protonmail.com", "zoho.com",
    "yandex.com", "gmx.com",
)

enum class CompanyWizardMode {
    SIGNUP,

    COMPLETE_REGISTRATION,
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateCompanyScreen(
    onBack: () -> Unit,
    onCreated: (Company) -> Unit,
    mode: CompanyWizardMode = CompanyWizardMode.SIGNUP,
    onOpenTerms: () -> Unit = {},
    onOpenPrivacy: () -> Unit = {},
    vm: CreateCompanyViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(mode) { vm.begin(mode) }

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
        Header(
            title = if (ui.isCompletingRegistration) "Complete Company Registration" else "Create Company Account",
            step = ui.step,
            totalSteps = ui.totalSteps,
            stepLabel = ui.stepLabel,
            subtitle = "Your account is verified — finish your company profile to get started."
                .takeIf { ui.isCompletingRegistration },
        )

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
            ui.isCompletingRegistration && ui.step == ui.totalSteps ->
                if (ui.isVerifying) "Creating Company..." else "Create Company"
            ui.step == 5 && ui.sessionReady ->
                if (ui.isVerifying) "Creating Company..." else "Retry"
            ui.step == 4 -> "Continue to Verification"
            ui.step == 5 -> if (ui.isVerifying) "Creating Account..." else "Verify & Create Account"
            else -> "Next"
        }
        val buttonEnabled = when {
            ui.isCompletingRegistration && ui.step == ui.totalSteps -> !ui.isVerifying && !ui.uploading
            ui.step == 5 -> !ui.isVerifying && (ui.sessionReady || ui.verificationCode.length == 6)
            else -> !ui.isSubmitting && !ui.uploading && !ui.stepBlocked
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

@Composable
private fun Header(title: String, step: Int, totalSteps: Int, stepLabel: String, subtitle: String?) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Filled.Business, null, tint = colors.blue, modifier = Modifier.size(22.dp))
            Text(title, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
        }
        subtitle?.let { Text(it, style = LokipsType.sans(14), color = colors.muted) }
        Text(
            "Step $step of $totalSteps - $stepLabel",
            style = LokipsType.sans(14),
            color = colors.muted,
        )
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
            UsernameStatusView(ui.usernameStatus, ui.username)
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
            EmailStatusView(ui.emailStatus, ui.email)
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
            Text(PasswordPolicy.HINT, style = LokipsType.sans(12), color = colors.muted)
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

@Composable
private fun UsernameStatusView(status: UsernameStatus, username: String) {
    val colors = LokipsTheme.colors
    when (status) {
        UsernameStatus.CHECKING ->
            Text("Checking availability...", style = LokipsType.sans(12), color = colors.muted)
        UsernameStatus.AVAILABLE ->
            Text("✓ @$username is available", style = LokipsType.sans(12), color = colors.success)
        UsernameStatus.TAKEN ->
            Text("✗ @$username is already taken. Try another.", style = LokipsType.sans(12), color = colors.error)
        UsernameStatus.INVALID ->
            Text(
                "User ID must be 3-20 characters. Lowercase letters, numbers, underscores only. " +
                    "Must start with a letter.",
                style = LokipsType.sans(12),
                color = colors.error,
            )
        UsernameStatus.IDLE -> Unit
    }
}

@Composable
private fun EmailStatusView(status: UsernameStatus, email: String) {
    val colors = LokipsTheme.colors
    when (status) {
        UsernameStatus.CHECKING ->
            Text("Checking availability...", style = LokipsType.sans(12), color = colors.muted)
        UsernameStatus.AVAILABLE ->
            Text("✓ $email is available", style = LokipsType.sans(12), color = colors.success)
        UsernameStatus.TAKEN ->
            Text(
                "✗ $email already has a Lokips account. Sign in instead, or use another address.",
                style = LokipsType.sans(12),
                color = colors.error,
            )
        UsernameStatus.INVALID ->
            Text("Enter a valid email address.", style = LokipsType.sans(12), color = colors.error)
        UsernameStatus.IDLE -> Unit
    }
}

@Composable
private fun LabeledField(label: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        content()
    }
}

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
    private val draftStore: CompanyWizardDraftStore,
) : ViewModel() {

    data class UiState(
        val step: Int = 1,
        val mode: CompanyWizardMode = CompanyWizardMode.SIGNUP,
        val name: String = "",
        val username: String = "",
        val usernameStatus: UsernameStatus = UsernameStatus.IDLE,
        val industry: String = "",
        val size: String = "",
        val website: String = "",
        val email: String = "",
        val emailStatus: UsernameStatus = UsernameStatus.IDLE,
        val phoneCode: PhoneCountry = PhoneCountry.india,
        val phone: String = "",
        val country: String = "India",
        val city: String = "",
        val address: String = "",
        val tagline: String = "",
        val description: String = "",
        val adminEmail: String = "",
        val password: String = "",
        val confirmPassword: String = "",
        val showPassword: Boolean = false,
        val showConfirmPassword: Boolean = false,
        val verificationCode: String = "",
        val verificationError: String? = null,
        val isVerifying: Boolean = false,
        val sessionReady: Boolean = false,
        val avatarUrl: String? = null,
        val bannerUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val infoMessage: String? = null,
        val created: Company? = null,
    ) {
        val isCompletingRegistration: Boolean get() = mode == CompanyWizardMode.COMPLETE_REGISTRATION

        val totalSteps: Int get() = if (isCompletingRegistration) PROFILE_STEPS else SIGNUP_STEPS

        val stepLabel: String
            get() = when (step) {
                1 -> "Basic Information"
                2 -> "Contact & Location"
                3 -> "About Your Company"
                4 -> "Account Credentials"
                else -> "Email Verification"
            }

        val stepBlocked: Boolean
            get() = when {
                isCompletingRegistration -> false
                step == 1 -> usernameStatus == UsernameStatus.TAKEN || usernameStatus == UsernameStatus.INVALID
                step == 2 -> emailStatus == UsernameStatus.TAKEN || emailStatus == UsernameStatus.INVALID
                else -> false
            }
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun setName(v: String) = _ui.update { it.copy(name = v) }

    fun setUsername(v: String) {
        val cleaned = v.lowercase().filter { c -> c.isDigit() || c in 'a'..'z' || c == '_' }.take(20)
        _ui.update { it.copy(username = cleaned) }
        checkUsername(cleaned)
    }

    fun setIndustry(v: String) = _ui.update { it.copy(industry = v) }
    fun setSize(v: String) = _ui.update { it.copy(size = v) }
    fun setWebsite(v: String) = _ui.update { it.copy(website = v) }

    fun setEmail(v: String) {
        _ui.update { it.copy(email = v) }
        checkEmail(v.trim())
    }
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

    private var usernameCheckSeq = 0
    private var emailCheckSeq = 0

    private fun checkUsername(raw: String) {
        val seq = ++usernameCheckSeq
        val status = when {
            raw.length < 3 -> UsernameStatus.IDLE
            !USERNAME_REGEX.matches(raw) -> UsernameStatus.INVALID
            else -> null
        }
        if (status != null) {
            _ui.update { it.copy(usernameStatus = status) }
            return
        }
        _ui.update { it.copy(usernameStatus = UsernameStatus.CHECKING) }
        viewModelScope.launch {
            delay(AVAILABILITY_DEBOUNCE_MS)
            if (seq != usernameCheckSeq) return@launch
            val taken = runCatching { authRepository.exists(raw).first }.getOrDefault(false)
            if (seq != usernameCheckSeq) return@launch
            _ui.update {
                it.copy(usernameStatus = if (taken) UsernameStatus.TAKEN else UsernameStatus.AVAILABLE)
            }
        }
    }

    private fun checkEmail(raw: String) {
        val seq = ++emailCheckSeq
        if (raw.isEmpty()) {
            _ui.update { it.copy(emailStatus = UsernameStatus.IDLE) }
            return
        }
        _ui.update { it.copy(emailStatus = UsernameStatus.CHECKING) }
        viewModelScope.launch {
            delay(AVAILABILITY_DEBOUNCE_MS)
            if (seq != emailCheckSeq) return@launch
            if (!EMAIL_REGEX.matches(raw)) {
                _ui.update { it.copy(emailStatus = UsernameStatus.INVALID) }
                return@launch
            }
            val taken = runCatching { authRepository.exists(raw).first }.getOrDefault(false)
            if (seq != emailCheckSeq) return@launch
            _ui.update { it.copy(emailStatus = if (taken) UsernameStatus.TAKEN else UsernameStatus.AVAILABLE) }
        }
    }

    private var begun = false

    fun begin(mode: CompanyWizardMode) {
        if (begun) return
        begun = true
        val stored = draftStore.read()
        if (mode == CompanyWizardMode.SIGNUP) {
            if (stored != null && !stored.verified) draftStore.clear()
            return
        }
        val draft = stored?.takeIf { it.verified && it.userId == sessionManager.user?.id }
        mirrorProfileOnCreate = true
        _ui.update { state ->
            val resumed = draft?.let { state.applyDraft(it) } ?: state
            resumed.copy(
                mode = mode,
                sessionReady = true,
                step = (draft?.step ?: 1).coerceIn(1, PROFILE_STEPS),
                adminEmail = draft?.adminEmail?.ifBlank { null } ?: sessionManager.user?.email.orEmpty(),
                usernameStatus = UsernameStatus.IDLE,
                emailStatus = UsernameStatus.IDLE,
            )
        }
    }

    private fun UiState.applyDraft(d: CompanyWizardDraft) = copy(
        name = d.name.ifBlank { name },
        username = d.username.ifBlank { username },
        industry = d.industry.ifBlank { industry },
        size = d.size.ifBlank { size },
        website = d.website.ifBlank { website },
        email = d.email.ifBlank { email },
        phoneCode = PhoneCountry.all.firstOrNull { it.dialCode == d.phoneDialCode } ?: phoneCode,
        phone = d.phone.ifBlank { phone },
        country = d.country.ifBlank { country },
        city = d.city.ifBlank { city },
        address = d.address.ifBlank { address },
        tagline = d.tagline.ifBlank { tagline },
        description = d.description.ifBlank { description },
        avatarUrl = d.avatarUrl ?: avatarUrl,
        bannerUrl = d.bannerUrl ?: bannerUrl,
    )

    private fun persistDraft(verified: Boolean) {
        val s = _ui.value
        draftStore.write(
            CompanyWizardDraft(
                step = s.step,
                verified = verified,
                userId = sessionManager.user?.id,
                name = s.name,
                username = s.username,
                industry = s.industry,
                size = s.size,
                website = s.website,
                email = s.email,
                phoneDialCode = s.phoneCode.dialCode,
                phone = s.phone,
                country = s.country,
                city = s.city,
                address = s.address,
                tagline = s.tagline,
                description = s.description,
                adminEmail = s.adminEmail,
                avatarUrl = s.avatarUrl,
                bannerUrl = s.bannerUrl,
            ),
        )
    }

    override fun onCleared() {
        if (!_ui.value.sessionReady && _ui.value.created == null) draftStore.clear()
        super.onCleared()
    }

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
                if (!s.isCompletingRegistration && !USERNAME_REGEX.matches(s.username)) {
                    err(
                        "Company User ID must be 3-20 characters, start with a letter, and use only " +
                            "lowercase letters, numbers, and underscores",
                    )
                    return
                }
                if (s.stepBlocked) {
                    err("That Company User ID is already taken. Please choose another."); return
                }
                goTo(2)
            }
            2 -> {
                if (s.email.isBlank() || s.country.isBlank() || s.city.isBlank()) {
                    err("Please fill in all required fields"); return
                }
                if (s.stepBlocked) {
                    err("That company email already has a Lokips account. Please use another address."); return
                }
                goTo(3)
            }
            3 -> {
                if (s.description.isBlank()) {
                    err("Please provide a company description"); return
                }
                if (s.isCompletingRegistration) submit() else goTo(4)
            }
            4 -> sendVerification()
            else -> submit()
        }
    }

    private fun goTo(step: Int) {
        _ui.update { it.copy(step = step) }
        persistDraft(verified = _ui.value.sessionReady)
    }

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
        PasswordPolicy.validate(s.password)?.let { err(it); return }
        if (s.isSubmitting) return
        val target = s.adminEmail.ifBlank { s.email }
        _ui.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            val failure: String? = if (sessionManager.isSignedIn) {
                runCatching { authRepository.requestEmailVerification(target) }
                    .exceptionOrNull()?.let { it.message ?: "Could not send verification code" }
            } else {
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
            if (failure == null) persistDraft(verified = false)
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
                mirrorProfileOnCreate = !wasSignedIn
                _ui.update { it.copy(sessionReady = true) }
                persistDraft(verified = true)
            }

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

            draftStore.clear()
            _ui.update { it.copy(isVerifying = false, created = company.getOrNull()) }
        }
    }

    private var mirrorProfileOnCreate = false

    private fun err(m: String) = _ui.update { it.copy(error = m) }

    private companion object {
        const val SIGNUP_STEPS = 5
        const val PROFILE_STEPS = 3

        const val AVAILABILITY_DEBOUNCE_MS = 400L

        val USERNAME_REGEX = Regex("^[a-z][a-z0-9_]{2,19}$")
        val EMAIL_REGEX = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

        fun normalizeWebsite(raw: String): String? {
            val trimmed = raw.trim()
            if (trimmed.isEmpty()) return null
            val hasScheme = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://").containsMatchIn(trimmed)
            return if (hasScheme) trimmed else "https://$trimmed"
        }
    }
}
