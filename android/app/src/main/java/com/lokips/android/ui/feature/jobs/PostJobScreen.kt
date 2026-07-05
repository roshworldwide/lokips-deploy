package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardOptions
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.CreateJobPayload
import com.lokips.android.data.model.JobCredits
import com.lokips.android.data.model.JobMode
import com.lokips.android.data.model.JobType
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
 * Create a new job posting — port of iOS `PostJobView`. PUSHED screen with a back
 * arrow + a "Post" action in the bar (disabled until the title is ≥ 3 chars).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostJobScreen(
    onBack: () -> Unit,
    onOpenCredits: () -> Unit = {},
    vm: PostJobViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    PostJobContent(
        credits = ui.credits,
        isSubmitting = ui.isSubmitting,
        error = ui.error,
        onBack = onBack,
        onOpenCredits = onOpenCredits,
        onAskAiDescription = { toast.show("AI JD generation is coming soon", Icons.Outlined.AutoAwesome, HotOrange) },
        onSubmit = { title, company, location, mode, type, salary, experience, description, skillsRaw, postAsHot ->
            vm.submit(
                title = title,
                company = company,
                location = location,
                mode = mode,
                type = type,
                salary = salary,
                experience = experience,
                description = description,
                skillsRaw = skillsRaw,
                postAsHot = postAsHot,
                onSuccess = { toast.show(if (postAsHot) "🔥 Hot job posted" else "Job posted"); onBack() },
            )
        },
    )
}

/**
 * STATELESS Post-a-Job body — top bar with the Post action + the full multi-section
 * form. The credit balance arrives via [credits]; all free-text fields are local view
 * state. The screenshot test renders this directly (no VM / Hilt host).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PostJobContent(
    credits: JobCredits?,
    isSubmitting: Boolean,
    error: String?,
    onBack: () -> Unit,
    onOpenCredits: () -> Unit,
    onAskAiDescription: () -> Unit,
    onSubmit: (
        title: String,
        company: String,
        location: String,
        mode: JobMode,
        type: JobType,
        salary: String,
        experience: String,
        description: String,
        skillsRaw: String,
        postAsHot: Boolean,
    ) -> Unit,
) {
    val colors = LokipsTheme.colors

    var title by remember { mutableStateOf("") }
    var company by remember { mutableStateOf("") }
    var location by remember { mutableStateOf("") }
    var mode by remember { mutableStateOf(JobMode.REMOTE) }
    var type by remember { mutableStateOf(JobType.FULL_TIME) }
    var salary by remember { mutableStateOf("") }
    var experience by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var responsibilities by remember { mutableStateOf("") }
    var requirements by remember { mutableStateOf("") }
    var benefits by remember { mutableStateOf("") }
    var skillsRaw by remember { mutableStateOf("") }
    var applicationDeadline by remember { mutableStateOf("") }
    var contactEmail by remember { mutableStateOf("") }
    var website by remember { mutableStateOf("") }
    var postAsHot by remember { mutableStateOf(false) }

    val canSubmit = title.trim().length >= 3
    val hotJobs = credits?.hotJobs ?: 0

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Post a job", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Cancel", tint = colors.ink) }
            },
            actions = {
                Box(Modifier.padding(end = 12.dp)) {
                    if (isSubmitting) {
                        CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    } else {
                        Text(
                            "Post",
                            style = LokipsType.sans(16, FontWeight.Bold),
                            color = if (canSubmit) colors.blue else colors.muted,
                            modifier = Modifier.clickable(enabled = canSubmit) {
                                onSubmit(
                                    title, company, location, mode, type,
                                    salary, experience, description, skillsRaw, postAsHot,
                                )
                            },
                        )
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            FormSection("The role") {
                FormField(title, { title = it }, "Job title")
                FieldDivider()
                FormField(company, { company = it }, "Company")
                FieldDivider()
                FormField(location, { location = it }, "Location (e.g. Bengaluru, India)")
            }

            FormSection("Logistics") {
                Text("Work mode", style = LokipsType.sans(13), color = colors.muted)
                SegmentedRow(
                    options = JobMode.entries.map { it to modeLabel(it) },
                    selected = mode,
                    onSelect = { mode = it },
                )
                FieldDivider()
                Text("Employment type", style = LokipsType.sans(13), color = colors.muted)
                SegmentedRow(
                    options = jobTypeOrder.map { it to typeLabel(it) },
                    selected = type,
                    onSelect = { type = it },
                )
                FieldDivider()
                FormField(salary, { salary = it }, "Salary (e.g. ₹25–40L/yr)")
                FieldDivider()
                FormField(experience, { experience = it }, "Experience (e.g. 3–5 years)")
            }

            FormSection("Description") {
                // "✨ Ask AI" JD generation affordance (parity with web; coming soon).
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Job description", style = LokipsType.sans(13), color = colors.muted)
                    androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(HotOrange)
                            .clickable { onAskAiDescription() }
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Outlined.AutoAwesome, null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Text("Ask AI", style = LokipsType.sans(13, FontWeight.Bold), color = Color.White, modifier = Modifier.padding(start = 4.dp))
                    }
                }
                FormField(
                    description, { description = it },
                    "What the candidate will be doing",
                    singleLine = false,
                    minHeight = 120.dp,
                )
            }

            // Key Responsibilities / Requirements / Benefits — collected for structural
            // parity with the web Post-a-Job form (web keeps these as separate sections).
            FormSection("Details") {
                Text("Key responsibilities", style = LokipsType.sans(13), color = colors.muted)
                FormField(
                    responsibilities, { responsibilities = it },
                    "• Lead development of…\n• Collaborate with…",
                    singleLine = false,
                    minHeight = 90.dp,
                )
                FieldDivider()
                Text("Requirements", style = LokipsType.sans(13), color = colors.muted)
                FormField(
                    requirements, { requirements = it },
                    "• B.Tech in CS\n• 3+ years Python…",
                    singleLine = false,
                    minHeight = 90.dp,
                )
                FieldDivider()
                Text("Benefits & perks", style = LokipsType.sans(13), color = colors.muted)
                FormField(
                    benefits, { benefits = it },
                    "• Health insurance\n• Stock options…",
                    singleLine = false,
                    minHeight = 70.dp,
                )
            }

            FormSection(header = null, footer = "Up to 30 skills.") {
                FormField(
                    skillsRaw, { skillsRaw = it },
                    "Required skills (comma-separated)",
                    capitalize = false,
                )
            }

            FormSection("Application", footer = "https:// is added automatically.") {
                FormField(applicationDeadline, { applicationDeadline = it }, "Application deadline (e.g. 2026-08-31)", capitalize = false)
                FieldDivider()
                FormField(contactEmail, { contactEmail = it }, "Contact email", capitalize = false)
                FieldDivider()
                FormField(website, { website = it }, "Company website (company.com)", capitalize = false)
            }

            // "🔥 Post as HOT Job" — spends one hot-job credit on submit (web PostJob toggle).
            FormSection(header = null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(Icons.Filled.LocalFireDepartment, null, tint = HotOrange, modifier = Modifier.size(16.dp))
                            Text("Post as HOT Job", style = LokipsType.sans(15, FontWeight.SemiBold), color = HotOrange)
                        }
                        if (hotJobs > 0) {
                            Text("Pin at top of feed & search · $hotJobs available", fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
                        } else {
                            Text(
                                "No credits — buy in ✦ Luxury",
                                fontSize = 13.sp, fontFamily = InterFamily, color = colors.blue,
                                modifier = Modifier.clickable { onOpenCredits() },
                            )
                        }
                    }
                    Switch(
                        checked = postAsHot,
                        onCheckedChange = { postAsHot = it },
                        enabled = hotJobs > 0,
                        colors = SwitchDefaults.colors(checkedTrackColor = HotOrange),
                    )
                }
            }

            error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
        }
    }
}

@Composable
private fun FormSection(
    header: String?,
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
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) { content() }
        footer?.let { Text(it, fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted) }
    }
}

@Composable
private fun FormField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    singleLine: Boolean = true,
    minHeight: androidx.compose.ui.unit.Dp = 0.dp,
    capitalize: Boolean = true,
) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = minHeight)) {
        if (value.isEmpty()) {
            Text(placeholder, style = LokipsType.sans(15), color = colors.muted)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = singleLine,
            textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
            cursorBrush = SolidColor(colors.blue),
            keyboardOptions = KeyboardOptions(
                capitalization = if (capitalize) KeyboardCapitalization.Sentences else KeyboardCapitalization.None,
                keyboardType = KeyboardType.Text,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun FieldDivider() {
    HorizontalDivider(color = LokipsTheme.colors.border)
}

/** Inline segmented control — Picker-style choice strip (web/iOS Picker analog). */
@Composable
private fun <T> SegmentedRow(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEach { (value, label) ->
            val isOn = value == selected
            Text(
                text = label,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (isOn) Color.White else colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (isOn) colors.blue else colors.hover)
                    .clickable { onSelect(value) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

@HiltViewModel
class PostJobViewModel @Inject constructor(
    private val jobRepository: JobRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val credits: JobCredits? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    /** Load the hot-job credit balance so the "Post as HOT Job" toggle can gate itself. */
    fun load() {
        viewModelScope.launch {
            val credits = runCatching { jobRepository.credits() }.getOrNull()
            _ui.update { it.copy(credits = credits) }
        }
    }

    fun submit(
        title: String,
        company: String,
        location: String,
        mode: JobMode,
        type: JobType,
        salary: String,
        experience: String,
        description: String,
        skillsRaw: String,
        postAsHot: Boolean,
        onSuccess: () -> Unit,
    ) {
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val skills = skillsRaw.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            val payload = CreateJobPayload(
                title = title.trim(),
                company = company.takeIf { it.isNotEmpty() },
                location = location.takeIf { it.isNotEmpty() },
                mode = mode,
                type = type,
                salary = salary.takeIf { it.isNotEmpty() },
                experience = experience.takeIf { it.isNotEmpty() },
                description = description,
                skills = skills,
            )
            val result = runCatching { jobRepository.create(payload) }
            val created = result.getOrNull()
            if (created != null) {
                // Spend one hot-job credit to pin the new listing (web "Post as HOT Job").
                if (postAsHot) runCatching { jobRepository.promote(created.id) }
                _ui.update { it.copy(isSubmitting = false) }
                onSuccess()
            } else {
                _ui.update {
                    it.copy(isSubmitting = false, error = result.exceptionOrNull()?.message ?: "Couldn't post job")
                }
            }
        }
    }
}
