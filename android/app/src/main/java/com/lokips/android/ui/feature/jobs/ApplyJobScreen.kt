package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.ApplyJobPayload
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobCredits
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Apply form — port of iOS `ApplyJobView`. Pre-fills name + email from the
 * session; a "Hot Apply" toggle spends one hot-app credit. iOS presents this as a
 * `.sheet` from [JobDetailScreen]; a full-screen [Dialog] mirrors that.
 */
@Composable
fun ApplyJobScreen(
    job: Job,
    onDismiss: () -> Unit,
    onApplied: () -> Unit,
    onOpenCredits: () -> Unit = {},
    vm: ApplyJobViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(job.id) { vm.load() }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        ApplyJobContent(
            name = ui.name,
            email = ui.email,
            credits = ui.credits,
            isSubmitting = ui.isSubmitting,
            error = ui.error,
            onCancel = onDismiss,
            onSubmit = { coverNote, isHot ->
                vm.submit(
                    jobId = job.id,
                    coverNote = coverNote,
                    isHot = isHot,
                    onSuccess = {
                        toast.show("Application sent", Icons.Filled.LocalFireDepartment, colors.success)
                        onApplied()
                        onDismiss()
                    },
                )
            },
            onOpenCredits = onOpenCredits,
        )
    }
}

/**
 * STATELESS apply-form body — identity block + all form fields + the Hot-Apply
 * toggle. Session-derived [name]/[email] and the [credits] balance arrive as params;
 * the free-text form fields are local view state. The screenshot test renders this
 * directly (no VM / Hilt host).
 */
@Composable
internal fun ApplyJobContent(
    name: String,
    email: String,
    credits: JobCredits?,
    isSubmitting: Boolean,
    error: String?,
    onCancel: () -> Unit,
    onSubmit: (coverNote: String, isHot: Boolean) -> Unit,
    onOpenCredits: () -> Unit,
) {
    val colors = LokipsTheme.colors

    // Full apply form — mirrors the web ApplyJobPage fields. The backend `/apply`
    // endpoint only persists coverNote + isHot, so (like the web) the extra fields
    // are collected for the candidate to review; `whyInterested` becomes the coverNote.
    var phone by remember { mutableStateOf("") }
    var currentRole by remember { mutableStateOf("") }
    var experience by remember { mutableStateOf("") }
    var expectedSalary by remember { mutableStateOf("") }
    var noticePeriod by remember { mutableStateOf("") }
    var whyInterested by remember { mutableStateOf("") }
    var coverLetter by remember { mutableStateOf("") }
    var applyAsHot by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        SheetBar(
            title = "Apply",
            actionLabel = "Send",
            actionEnabled = whyInterested.isNotBlank() && !isSubmitting,
            isLoading = isSubmitting,
            onCancel = onCancel,
            onAction = { onSubmit(whyInterested.trim().ifEmpty { coverLetter.trim() }, applyAsHot) },
        )

        Column(
                modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                // Identity — sent with the application.
                Section(footer = "Profile details are sent with your application.") {
                    LabeledRow("Full name", name)
                    HairLine()
                    LabeledRow("Email", email)
                }

                Section(header = "Phone number") {
                    InputField(phone, { phone = it }, "+91 98765 43210")
                }

                Section(header = "Current role / title") {
                    InputField(currentRole, { currentRole = it }, "e.g. Software Engineer at Google")
                }

                Section(header = "Years of experience") {
                    ExperiencePicker(selected = experience, onSelect = { experience = it })
                }

                Section(header = "Expected salary") {
                    InputField(expectedSalary, { expectedSalary = it }, "e.g. ₹30L/yr")
                }

                Section(header = "Notice period") {
                    InputField(noticePeriod, { noticePeriod = it }, "e.g. Immediate, 30 days, 2 months")
                }

                // Required — distinct from the optional cover letter (web validation).
                Section(header = "Why are you interested? *") {
                    TextArea(
                        value = whyInterested,
                        onValueChange = { whyInterested = it },
                        placeholder = "Tell us why you're excited about this role…",
                    )
                }

                // Cover letter (optional)
                Section(header = "Cover letter") {
                    TextArea(
                        value = coverLetter,
                        onValueChange = { coverLetter = it },
                        placeholder = "Optional: share more about your background and interest…",
                    )
                }

                // Hot Apply
                val hotApps = credits?.hotApps ?: 0
                Section(footer = "Hot applications sort to the top of the publisher's inbox.") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Filled.LocalFireDepartment, null, tint = HotOrange, modifier = Modifier.size(16.dp))
                                Text("Hot Apply", style = LokipsType.sans(15, FontWeight.SemiBold), color = HotOrange)
                            }
                            credits?.let {
                                Text("${it.hotApps} credits left", fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
                            }
                        }
                        Switch(
                            checked = applyAsHot,
                            onCheckedChange = { applyAsHot = it },
                            enabled = hotApps > 0,
                            colors = SwitchDefaults.colors(checkedTrackColor = colors.blue),
                        )
                    }
                }

                if (hotApps == 0) {
                    Section {
                        Row(
                            modifier = Modifier.fillMaxWidth().clickable { onOpenCredits() },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(Icons.Filled.ShoppingCart, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                            Text("Out of hot credits — buy more", style = LokipsType.sans(15), color = colors.blue)
                        }
                    }
                }

                error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
            }
        }
}

/** Grouped section with an optional header / footer — mirrors iOS Form `Section`. */
@Composable
private fun Section(
    header: String? = null,
    footer: String? = null,
    content: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        header?.let { Text(it.uppercase(), style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted) }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surface)
                .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                .padding(14.dp),
        ) { content() }
        footer?.let { Text(it, fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted) }
    }
}

@Composable
private fun LabeledRow(label: String, value: String) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(15), color = colors.ink)
        Spacer(Modifier.weight(1f))
        Text(value, style = LokipsType.sans(15), color = colors.muted)
    }
}

@Composable
private fun HairLine() {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 10.dp).heightIn(min = 1.dp, max = 1.dp).background(colors.border))
}

/** Single-line labeled input used across the apply form. */
@Composable
private fun InputField(value: String, onValueChange: (String) -> Unit, placeholder: String) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth()) {
        if (value.isEmpty()) {
            Text(placeholder, style = LokipsType.sans(15), color = colors.muted)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** Years-of-experience dropdown — mirrors the web `<select>` options. */
@Composable
private fun ExperiencePicker(selected: String, onSelect: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val options = listOf(
        "Fresher", "0-1 years", "1-2 years", "2-3 years", "3-4 years",
        "4-5 years", "5-6 years", "6-7 years", "7-8 years", "8+ years",
    )
    var expanded by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { expanded = true },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                selected.ifEmpty { "Select experience" },
                style = LokipsType.sans(15),
                color = if (selected.isEmpty()) colors.muted else colors.ink,
            )
            Spacer(Modifier.weight(1f))
            Icon(Icons.Filled.ExpandMore, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { opt ->
                DropdownMenuItem(
                    text = { Text(opt, color = colors.ink) },
                    onClick = { onSelect(opt); expanded = false },
                )
            }
        }
    }
}

@Composable
private fun TextArea(value: String, onValueChange: (String) -> Unit, placeholder: String) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = 110.dp)) {
        if (value.isEmpty()) {
            Text(placeholder, style = LokipsType.sans(15), color = colors.muted)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun SheetBar(
    title: String,
    actionLabel: String,
    actionEnabled: Boolean,
    isLoading: Boolean,
    onCancel: () -> Unit,
    onAction: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Cancel", style = LokipsType.sans(16), color = colors.blue, modifier = Modifier.clickable { onCancel() })
        Spacer(Modifier.weight(1f))
        Text(title, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
        Spacer(Modifier.weight(1f))
        if (isLoading) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Text(
                actionLabel,
                style = LokipsType.sans(16, FontWeight.Bold),
                color = if (actionEnabled) colors.blue else colors.muted,
                modifier = Modifier.clickable(enabled = actionEnabled) { onAction() },
            )
        }
    }
}

@HiltViewModel
class ApplyJobViewModel @Inject constructor(
    private val jobRepository: JobRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val name: String = "",
        val email: String = "",
        val credits: JobCredits? = null,
        val isSubmitting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        val user = sessionManager.user
        _ui.update { it.copy(name = user?.name ?: "", email = user?.email ?: "") }
        viewModelScope.launch {
            val credits = runCatching { jobRepository.credits() }.getOrNull()
            _ui.update { it.copy(credits = credits) }
        }
    }

    fun submit(jobId: String, coverNote: String, isHot: Boolean, onSuccess: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val result = runCatching {
                jobRepository.apply(jobId, ApplyJobPayload(coverNote = coverNote, isHot = isHot))
            }
            if (result.isSuccess) {
                _ui.update { it.copy(isSubmitting = false) }
                onSuccess()
            } else {
                _ui.update {
                    it.copy(isSubmitting = false, error = result.exceptionOrNull()?.message ?: "Couldn't send application")
                }
            }
        }
    }
}
