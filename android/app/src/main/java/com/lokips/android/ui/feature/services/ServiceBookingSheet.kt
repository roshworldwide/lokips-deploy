package com.lokips.android.ui.feature.services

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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.LokipsService
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Static option lists for service booking forms — mirror of iOS `ServiceForms`. */
object ServiceForms {
    val states = listOf(
        "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat",
        "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
        "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
        "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
        "West Bengal", "Delhi", "Jammu & Kashmir", "Ladakh", "Puducherry", "Chandigarh",
        "Andaman & Nicobar", "Dadra & Nagar Haveli", "Lakshadweep",
    )
    val industries = listOf(
        "AgriTech", "AI / ML", "Automotive", "CleanTech", "E-commerce", "EdTech", "FinTech",
        "Gaming", "Hardware", "HealthTech", "Logistics", "Media", "Real Estate", "Retail",
        "SaaS", "Social", "Travel", "Web3", "Other",
    )
    val jobTypes = listOf(
        "Full-Time (On-site)", "Full-Time (Hybrid)", "Full-Time (Remote)", "Part-Time",
        "Contract", "Freelance", "Internship", "Apprenticeship",
    )
}

/**
 * Service-aware booking form — port of iOS `ServiceBookingView`. One adaptive
 * form keyed on the service's [category] collects the fields the web collects.
 * Physical service → booked here, paid on contact.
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
    val cat = service.category

    var name by remember { mutableStateOf(currentUser?.name ?: "") }
    var phone by remember { mutableStateOf("") }
    var legalName by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }
    var stateRegion by remember { mutableStateOf(ServiceForms.states[0]) }
    var pincode by remember { mutableStateOf("") }
    var industry by remember { mutableStateOf(ServiceForms.industries[0]) }
    var directors by remember { mutableStateOf("") }
    var currentCompany by remember { mutableStateOf("") }
    var appliedCompany by remember { mutableStateOf("") }
    var jobType by remember { mutableStateOf(ServiceForms.jobTypes[0]) }
    var details by remember { mutableStateOf("") }

    val ui by vm.ui.collectAsStateWithLifecycle()
    val canSubmit = name.trim().isNotEmpty() && !ui.isSubmitting

    val detailsPrompt = when (cat) {
        "Development" -> "Describe your project + tech preferences"
        "Interview" -> "Role, level, and what you want to focus on"
        else -> "What do you need help with?"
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
            // Header — title + submit
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    service.name,
                    style = LokipsType.sans(18, FontWeight.Bold),
                    color = colors.ink,
                    modifier = Modifier.weight(1f),
                )
                if (ui.isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                } else {
                    Text(
                        if (service.price <= 0) "Apply" else "Request",
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier.clickable(enabled = canSubmit) {
                            val form = buildForm(
                                cat, name, phone, details, legalName, directors, stateRegion,
                                city, pincode, industry, currentCompany, appliedCompany, jobType,
                            )
                            vm.book(service.id, form, onBooked)
                        },
                    )
                }
            }

            FieldGroup("Your details") {
                LokipsTextField(name, { name = it }, placeholder = "Full name")
                LokipsTextField(phone, { phone = it }, placeholder = "Phone", keyboardType = KeyboardType.Phone)
            }

            when (cat) {
                "Registration" -> FieldGroup("Company") {
                    LokipsTextField(legalName, { legalName = it }, placeholder = "Company name")
                    LokipsTextField(directors, { directors = it }, placeholder = "Number of directors", keyboardType = KeyboardType.Number)
                    PickerField("State", stateRegion, ServiceForms.states) { stateRegion = it }
                    LokipsTextField(city, { city = it }, placeholder = "City")
                    LokipsTextField(pincode, { pincode = it }, placeholder = "Pincode", keyboardType = KeyboardType.Number)
                }
                "Consultation", "Courses" -> FieldGroup("About your venture") {
                    LokipsTextField(legalName, { legalName = it }, placeholder = "Legal / business name")
                    PickerField("Industry", industry, ServiceForms.industries) { industry = it }
                    LokipsTextField(directors, { directors = it }, placeholder = "Number of directors / founders", keyboardType = KeyboardType.Number)
                    PickerField("State", stateRegion, ServiceForms.states) { stateRegion = it }
                    LokipsTextField(city, { city = it }, placeholder = "City")
                }
                "Interview" -> FieldGroup("Interview context") {
                    LokipsTextField(currentCompany, { currentCompany = it }, placeholder = "Current company")
                    LokipsTextField(appliedCompany, { appliedCompany = it }, placeholder = "Company you're applying to")
                    PickerField("Job type", jobType, ServiceForms.jobTypes) { jobType = it }
                }
                "Development" -> FieldGroup("Project") {
                    PickerField("Industry", industry, ServiceForms.industries) { industry = it }
                    PickerField("State", stateRegion, ServiceForms.states) { stateRegion = it }
                }
            }

            FieldGroup("Tell us more") {
                LokipsTextField(details, { details = it }, placeholder = detailsPrompt, singleLine = false)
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

private fun buildForm(
    cat: String,
    name: String,
    phone: String,
    details: String,
    legalName: String,
    directors: String,
    stateRegion: String,
    city: String,
    pincode: String,
    industry: String,
    currentCompany: String,
    appliedCompany: String,
    jobType: String,
): Map<String, String> {
    val form = linkedMapOf("name" to name, "phone" to phone, "details" to details)
    when (cat) {
        "Registration" -> {
            form["companyName"] = legalName; form["directors"] = directors
            form["state"] = stateRegion; form["city"] = city; form["pincode"] = pincode
        }
        "Consultation", "Courses" -> {
            form["legalName"] = legalName; form["industry"] = industry
            form["directors"] = directors; form["state"] = stateRegion; form["city"] = city
        }
        "Interview" -> {
            form["currentCompany"] = currentCompany; form["appliedCompany"] = appliedCompany; form["jobType"] = jobType
        }
        "Development" -> {
            form["industry"] = industry; form["state"] = stateRegion
        }
    }
    return form
}

@Composable
private fun FieldGroup(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        content()
    }
}

/** Dropdown-backed picker styled like [LokipsTextField] (the iOS Form `Picker`). */
@Composable
private fun PickerField(
    label: String,
    selected: String,
    options: List<String>,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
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
            androidx.compose.material3.Icon(Icons.Filled.ArrowDropDown, label, tint = colors.muted)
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
