package com.lokips.android.ui.feature.services

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.LokipsService
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Static option lists for service booking forms — mirror of the web
 * `STARTUP_INDUSTRIES`, `INDIA_STATES`, `INCORPORATION_TYPES`, `JOB_TYPES`.
 */
object ServiceForms {
    val states = listOf(
        "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
        "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
        "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
        "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
        "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
        // Union Territories
        "Andaman and Nicobar Islands", "Chandigarh",
        "Dadra and Nagar Haveli and Daman and Diu", "Delhi (National Capital Territory)",
        "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
    )
    val industries = listOf(
        "Agriculture & Agritech",
        "Artificial Intelligence & Machine Learning",
        "Automotive & Electric Vehicles",
        "Biotechnology & Life Sciences",
        "Blockchain & Web3",
        "Climate Tech & Clean Energy",
        "Construction & Real Estate",
        "Consumer Goods & Retail",
        "Cybersecurity",
        "Defence & Aerospace",
        "E-Commerce",
        "Education & Edtech",
        "Fashion & Apparel",
        "Fintech & Financial Services",
        "Food & Beverage",
        "Gaming & Esports",
        "Government & Public Services",
        "Healthcare & Healthtech",
        "Hospitality & Travel",
        "HR Tech & Recruitment",
        "Legal Tech",
        "Logistics & Supply Chain",
        "Manufacturing & Industry 4.0",
        "Media & Entertainment",
        "Mental Health & Wellness",
        "Non-Profit & Social Impact",
        "Pharmaceutical",
        "SaaS & Enterprise Software",
        "Sports & Fitness",
        "Telecommunications",
        "Other",
    )
    val jobTypes = listOf(
        "Full-Time (On-site)", "Full-Time (Hybrid)", "Full-Time (Remote)", "Part-Time",
        "Contract Based", "Freelance", "Internship", "Apprenticeship",
    )
    val incorporationTypes = listOf(
        "Private Limited Company", "Public Limited Company",
        "Limited Liability Partnership", "One Person Company",
        "Partnership Firm", "Sole Proprietorship",
        "Section 8 Company (Non-Profit)", "Nidhi Company",
        "Producer Company", "Not Sure — Help Me Decide",
    )
    val pageCounts = listOf("2", "4", "6", "8", "10+")
}

/**
 * Service-aware booking form — mirror of the per-service web modals
 * (BookingModal / IncorporationModal / StartupConsultationModal / MockPitchModal /
 * DayBeforeInterviewModal / PitchYourProjectModal / WebDev + MobileApp modals).
 * One adaptive form keyed on the service's [LokipsService.id]. Physical service →
 * booked here, paid on contact.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServiceBookingSheet(
    service: LokipsService,
    vm: ServiceDetailViewModel,
    onDismiss: () -> Unit,
    onBooked: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val currentUser = LocalCurrentUser.current
    val id = service.id

    var name by remember { mutableStateOf(currentUser?.name ?: "") }
    var email by remember { mutableStateOf(currentUser?.email ?: "") }
    var phone by remember { mutableStateOf("") }
    var issue by remember { mutableStateOf("") }
    var companyName by remember { mutableStateOf("") }
    var directors by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }
    var stateRegion by remember { mutableStateOf(ServiceForms.states[13]) } // Maharashtra
    var pincode by remember { mutableStateOf("") }
    var incType by remember { mutableStateOf(ServiceForms.incorporationTypes[0]) }
    var legalName by remember { mutableStateOf("") }
    var industry by remember { mutableStateOf(ServiceForms.industries[0]) }
    var description by remember { mutableStateOf("") }
    var currentCompany by remember { mutableStateOf("") }
    var currentIndustry by remember { mutableStateOf(ServiceForms.industries[0]) }
    var currentCtc by remember { mutableStateOf("") }
    var appliedCompany by remember { mutableStateOf("") }
    var appliedIndustry by remember { mutableStateOf(ServiceForms.industries[0]) }
    var jobType by remember { mutableStateOf(ServiceForms.jobTypes[0]) }
    var expectedCtc by remember { mutableStateOf("") }
    var pages by remember { mutableStateOf(ServiceForms.pageCounts[0]) }
    var background by remember { mutableStateOf("Tech") }
    var hasWebsite by remember { mutableStateOf("No") }
    var pitchDeck by remember { mutableStateOf<String?>(null) }
    var resume by remember { mutableStateOf<String?>(null) }
    var details by remember { mutableStateOf("") }

    val ui by vm.ui.collectAsStateWithLifecycle()
    // srv-2/3/5/7 collect no Name field (web parity) — gate on their primary field.
    val primaryFilled = when (id) {
        "srv-2" -> companyName.trim().isNotEmpty()
        "srv-3", "srv-5", "srv-7" -> legalName.trim().isNotEmpty()
        else -> name.trim().isNotEmpty()
    }
    val canSubmit = primaryFilled && !ui.isSubmitting

    fun submit() {
        val form = linkedMapOf<String, String>("name" to name, "phone" to phone)
        when (id) {
            "srv-1" -> { form["email"] = email; form["issue"] = issue }
            "srv-2" -> {
                form.remove("name")
                form["companyName"] = companyName; form["directors"] = directors
                form["city"] = city; form["state"] = stateRegion
                form["pincode"] = pincode; form["incType"] = incType
            }
            "srv-3" -> {
                form.remove("name"); form.remove("phone")
                form["legalName"] = legalName; form["industry"] = industry
                form["directors"] = directors; form["description"] = description
                form["state"] = stateRegion; form["city"] = city
            }
            "srv-5", "srv-7" -> {
                form.remove("name"); form.remove("phone")
                form["legalName"] = legalName; form["industry"] = industry
                form["directors"] = directors; form["description"] = description
                form["state"] = stateRegion; form["city"] = city
            }
            "srv-6" -> {
                form["currentCompany"] = currentCompany; form["currentIndustry"] = currentIndustry
                form["currentCtc"] = currentCtc; form["appliedCompany"] = appliedCompany
                form["appliedIndustry"] = appliedIndustry; form["jobType"] = jobType
                form["expectedCtc"] = expectedCtc
            }
            "srv-8" -> {
                form["city"] = city; form["state"] = stateRegion; form["pages"] = pages
                form["industry"] = industry; form["background"] = background
                form["description"] = description
            }
            "srv-9" -> {
                form["city"] = city; form["state"] = stateRegion; form["pages"] = pages
                form["industry"] = industry; form["background"] = background
                form["hasWebsite"] = hasWebsite; form["description"] = description
            }
            else -> { form["details"] = details }
        }
        vm.book(service.id, form, onBooked)
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Header — title + inline submit action.
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        bookingTitle(id, service.name),
                        style = LokipsType.sans(18, FontWeight.Bold),
                        color = colors.ink,
                    )
                    Text(
                        if (service.price <= 0) "Free service · ${service.priceNote}"
                        else "${service.priceLabel} ${service.priceNote}",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                    )
                }
                if (ui.isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                } else {
                    Text(
                        submitLabel(id, service.price <= 0),
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier.clickable(enabled = canSubmit) { submit() },
                    )
                }
            }

            when (id) {
                "srv-1" -> {
                    FieldGroup("Your details") {
                        LabeledField("Your Name") { LokipsTextField(name, { name = it }, placeholder = "Full name") }
                        LabeledField("Email Address") { LokipsTextField(email, { email = it }, placeholder = "your@email.com", keyboardType = KeyboardType.Email) }
                        LabeledField("Phone Number", "We'll call you on this number within 5 minutes") {
                            LokipsTextField(phone, { phone = it }, placeholder = "+91 XXXXXXXXXX", keyboardType = KeyboardType.Phone)
                        }
                        LabeledField("Explain your issue briefly", "The more detail you share, the faster we solve it") {
                            LokipsTextField(issue, { issue = it }, placeholder = "e.g. My React app crashes with TypeError when fetching API data…", singleLine = false)
                        }
                    }
                }
                "srv-2" -> {
                    FieldGroup("Company") {
                        LabeledField("Proposed Company Name", "MCA will verify availability during filing") {
                            LokipsTextField(companyName, { companyName = it }, placeholder = "e.g. Lokips Technologies")
                        }
                        LabeledField("Number of Directors", "Minimum 2 for Pvt Ltd, 1 for OPC") {
                            LokipsTextField(directors, { directors = it }, placeholder = "e.g. 2", keyboardType = KeyboardType.Number)
                        }
                        LabeledField("City") { LokipsTextField(city, { city = it }, placeholder = "e.g. Bengaluru") }
                        PickerField("State / Union Territory", stateRegion, ServiceForms.states) { stateRegion = it }
                        LabeledField("Pincode") { LokipsTextField(pincode, { pincode = it.filter(Char::isDigit).take(6) }, placeholder = "6-digit pincode", keyboardType = KeyboardType.Number) }
                        PickerField("Incorporation Type", incType, ServiceForms.incorporationTypes) { incType = it }
                        if (incType == "Not Sure — Help Me Decide") {
                            Text(
                                "No problem! Our team will explain all options and help you choose the right one during the consultation.",
                                style = LokipsType.sans(12),
                                color = colors.blue,
                            )
                        }
                    }
                }
                "srv-3", "srv-5", "srv-7" -> {
                    FieldGroup("About your startup") {
                        LabeledField("Startup Legal Name", "As registered or planned to be registered") {
                            LokipsTextField(legalName, { legalName = it }, placeholder = "e.g. Acme Technologies Private Limited")
                        }
                        PickerField("Industry", industry, ServiceForms.industries) { industry = it }
                        LabeledField("Number of Directors / Founders") {
                            LokipsTextField(directors, { directors = it }, placeholder = "e.g. 2", keyboardType = KeyboardType.Number)
                        }
                        LabeledField("Startup Description") {
                            LokipsTextField(description, { description = it }, placeholder = "Briefly describe what your startup does, current stage, and what you need help with…", singleLine = false)
                        }
                        PickerField("State / Union Territory", stateRegion, ServiceForms.states) { stateRegion = it }
                        LabeledField("City") { LokipsTextField(city, { city = it }, placeholder = "Mumbai") }
                        if (id == "srv-5" || id == "srv-7") {
                            FileUploadField("Pitch Deck (PDF only)", pitchDeck) { pitchDeck = it }
                        }
                    }
                }
                "srv-6" -> {
                    FieldGroup("Your details") {
                        LabeledField("Full Name") { LokipsTextField(name, { name = it }, placeholder = "Your full name") }
                        LabeledField("Phone Number") { LokipsTextField(phone, { phone = it.filter(Char::isDigit).take(10) }, placeholder = "10-digit mobile number", keyboardType = KeyboardType.Phone) }
                    }
                    FieldGroup("Current Position") {
                        LabeledField("Current Company") { LokipsTextField(currentCompany, { currentCompany = it }, placeholder = "e.g. Infosys, Startup, Fresher") }
                        PickerField("Current Industry", currentIndustry, ServiceForms.industries) { currentIndustry = it }
                        LabeledField("Current CTC") { LokipsTextField(currentCtc, { currentCtc = it }, placeholder = "e.g. ₹6 LPA or Fresher") }
                    }
                    FieldGroup("Applied Position") {
                        LabeledField("Company You Applied To") { LokipsTextField(appliedCompany, { appliedCompany = it }, placeholder = "e.g. Google, Amazon, Razorpay") }
                        PickerField("Applied Company Industry", appliedIndustry, ServiceForms.industries) { appliedIndustry = it }
                        PickerField("Job Type", jobType, ServiceForms.jobTypes) { jobType = it }
                        LabeledField("Expected CTC") { LokipsTextField(expectedCtc, { expectedCtc = it }, placeholder = "e.g. ₹12 LPA") }
                        FileUploadField("Resume (PDF only)", resume) { resume = it }
                    }
                }
                "srv-8", "srv-9" -> {
                    FieldGroup("Project") {
                        LabeledField("Full Name") { LokipsTextField(name, { name = it }, placeholder = "Your full name") }
                        LabeledField("Phone Number") { LokipsTextField(phone, { phone = it }, placeholder = "+91 XXXXX XXXXX", keyboardType = KeyboardType.Phone) }
                        LabeledField("City") { LokipsTextField(city, { city = it }, placeholder = "e.g. Bengaluru") }
                        PickerField("State / Union Territory", stateRegion, ServiceForms.states) { stateRegion = it }
                        PickerField(if (id == "srv-9") "Number of Screens / Sections" else "Number of Pages / Screens", pages, ServiceForms.pageCounts) { pages = it }
                        PickerField("Industry", industry, ServiceForms.industries) { industry = it }
                        SegmentToggle("Your Background", listOf("Tech", "Non-Tech"), background) { background = it }
                        if (id == "srv-9") {
                            PickerField("Do You Have an Existing Website?", hasWebsite, listOf("Yes", "No")) { hasWebsite = it }
                        }
                        LabeledField("Describe What You Want to Build") {
                            LokipsTextField(description, { description = it.take(500) }, placeholder = "Briefly describe your project — features, goals, tech preferences…", singleLine = false)
                        }
                        Text(
                            "Actual time frame and cost may vary depending upon your needs.",
                            style = LokipsType.sans(12),
                            color = colors.muted,
                        )
                    }
                }
                else -> {
                    FieldGroup("Your details") {
                        LabeledField("Full Name") { LokipsTextField(name, { name = it }, placeholder = "Full name") }
                        LabeledField("Phone Number") { LokipsTextField(phone, { phone = it }, placeholder = "Phone", keyboardType = KeyboardType.Phone) }
                    }
                    FieldGroup("Tell us more") {
                        LokipsTextField(details, { details = it }, placeholder = "What do you need help with?", singleLine = false)
                    }
                }
            }

            Text(
                if (service.price <= 0) {
                    "Free — ${service.priceNote}. ${service.responseTime}."
                } else {
                    "${service.priceLabel} ${service.priceNote} · paid securely with the expert. ${service.responseTime}."
                },
                style = LokipsType.sans(12),
                color = colors.muted,
            )
        }
    }
}

private fun bookingTitle(id: String, name: String): String = when (id) {
    "srv-2" -> "Get Started — $name"
    "srv-7" -> "Submit Your Pitch"
    else -> "Book $name"
}

private fun submitLabel(id: String, free: Boolean): String = when (id) {
    "srv-2" -> "Submit"
    "srv-8", "srv-9" -> "Submit"
    else -> if (free) "Apply" else "Request"
}

@Composable
internal fun FieldGroup(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(title.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        content()
    }
}

/** A labelled field row with an optional helper line below. */
@Composable
internal fun LabeledField(
    label: String,
    helper: String? = null,
    field: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        field()
        if (helper != null) {
            Text(helper, style = LokipsType.sans(11), color = colors.muted)
        }
    }
}

/** Segmented single-choice control (web Tech/Non-Tech toggle). */
@Composable
internal fun SegmentToggle(
    label: String,
    options: List<String>,
    selected: String,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            options.forEach { opt ->
                val on = opt == selected
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (on) colors.blue.copy(alpha = 0.12f) else colors.surface)
                        .border(1.5.dp, if (on) colors.blue else colors.border, RoundedCornerShape(10.dp))
                        .clickable { onSelect(opt) }
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(opt, style = LokipsType.sans(14, FontWeight.SemiBold), color = if (on) colors.blue else colors.muted)
                }
            }
        }
    }
}

/** PDF upload control — captures a document name for display (mirror of the web
 * pitch-deck / resume dashed upload). The web collects the file client-side only,
 * so we surface the chosen file name without transmitting it. */
@Composable
internal fun FileUploadField(
    label: String,
    fileName: String?,
    onPicked: (String?) -> Unit,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        val displayName = runCatching {
            context.contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && c.moveToFirst()) c.getString(idx) else null
            }
        }.getOrNull() ?: uri.lastPathSegment
        onPicked(displayName)
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(if (fileName != null) colors.blue.copy(alpha = 0.08f) else colors.surface)
                .border(1.5.dp, if (fileName != null) colors.blue else colors.border, RoundedCornerShape(10.dp))
                .clickable { launcher.launch("application/pdf") }
                .padding(horizontal = 12.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Filled.UploadFile, null, tint = if (fileName != null) colors.blue else colors.muted, modifier = Modifier.size(20.dp))
            Text(
                fileName ?: "Click to upload (PDF)",
                style = LokipsType.sans(13),
                color = if (fileName != null) colors.blue else colors.muted,
            )
        }
        Text("PDF format only", style = LokipsType.sans(11), color = colors.muted)
    }
}

/** Dropdown-backed picker styled like [LokipsTextField]. */
@Composable
internal fun PickerField(
    label: String,
    selected: String,
    options: List<String>,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
        Box {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(colors.surface)
                    .border(1.dp, colors.border, RoundedCornerShape(8.dp))
                    .clickable { expanded = true }
                    .padding(horizontal = 12.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(selected, style = LokipsType.sans(17), color = colors.ink, modifier = Modifier.weight(1f))
                Spacer(Modifier.size(6.dp))
                Icon(Icons.Filled.ArrowDropDown, label, tint = colors.muted)
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                options.forEach { opt ->
                    DropdownMenuItem(
                        text = { Text((if (opt == selected) "✓ " else "") + opt, color = colors.ink) },
                        onClick = { expanded = false; onSelect(opt) },
                    )
                }
            }
        }
    }
}
