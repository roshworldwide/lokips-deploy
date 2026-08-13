package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.WorkOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.compose.ui.text.style.TextOverflow
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.model.JobMode
import com.lokips.android.data.model.JobType
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job as CoroutineJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Orange used for the "🔥 HOT JOB" treatment across Jobs screens (matches iOS `.orange`). */
internal val HotOrange = Color(0xFFFF9500)

/**
 * Browse jobs — port of iOS `JobsListView`. Search capsule + Hot/Remote/Hybrid/
 * On-site/Full-time/etc. filter chips, job rows with a hot badge below. Lives in
 * the home's "Work" tab, so its top bar is a SECTION header (hamburger).
 */
@Composable
fun JobsListScreen(
    onOpenJob: (String) -> Unit,
    onPostJob: () -> Unit,
    onOpenDrawer: () -> Unit,
    onOpenCredits: () -> Unit,
    onOpenManage: () -> Unit = {},
    viewModel: JobsListViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    var applyingJob by remember { mutableStateOf<Job?>(null) }

    JobsListContent(
        ui = ui,
        onQueryChange = viewModel::onQueryChange,
        onClearFilters = viewModel::clearFilters,
        onToggleHot = viewModel::toggleHot,
        onToggleMode = viewModel::toggleMode,
        onToggleType = viewModel::toggleType,
        onOpenDrawer = onOpenDrawer,
        onPostJob = onPostJob,
        onOpenCredits = onOpenCredits,
        onOpenManage = onOpenManage,
        onOpenJob = onOpenJob,
        onApply = { applyingJob = it },
    )

    // Inline quick-apply — mirrors the web JobCard "Apply →" that opens the apply flow
    // directly from the feed. Hosts the same sheet [JobDetailScreen] uses.
    applyingJob?.let { job ->
        ApplyJobScreen(
            job = job,
            onDismiss = { applyingJob = null },
            // Flip the row to "✓ Applied" straight away so the quick-apply can't
            // be tapped twice; a 409 (stale row) refetches the list instead.
            onApplied = { viewModel.markApplied(job.id); applyingJob = null },
            onAlreadyApplied = { viewModel.load(); applyingJob = null },
            onOpenCredits = onOpenCredits,
        )
    }
}

/**
 * STATELESS Jobs-list body — top bar + search + filter chips + the job rows. All
 * data arrives via [ui] and every action is a callback, so the screenshot test can
 * render it directly with a mock [JobsListViewModel.UiState] (no VM / Hilt host).
 */
@Composable
internal fun JobsListContent(
    ui: JobsListViewModel.UiState,
    onQueryChange: (String) -> Unit,
    onClearFilters: () -> Unit,
    onToggleHot: () -> Unit,
    onToggleMode: (JobMode) -> Unit,
    onToggleType: (JobType) -> Unit,
    onOpenDrawer: () -> Unit,
    onPostJob: () -> Unit,
    onOpenCredits: () -> Unit,
    onOpenManage: () -> Unit,
    onOpenJob: (String) -> Unit,
    onApply: (Job) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        JobsTopBar(
            isCompany = ui.isCompany,
            onOpenDrawer = onOpenDrawer,
            onPostJob = onPostJob,
            onOpenCredits = onOpenCredits,
            onOpenManage = onOpenManage,
        )

        SearchField(query = ui.query, onQueryChange = onQueryChange)
        FilterChips(
            modeFilter = ui.modeFilter,
            typeFilter = ui.typeFilter,
            hotOnly = ui.hotOnly,
            onAll = onClearFilters,
            onToggleHot = onToggleHot,
            onToggleMode = onToggleMode,
            onToggleType = onToggleType,
        )
        HorizontalDivider(color = colors.border)

        val list = ui.visibleJobs
        when {
            ui.isLoading && ui.jobs.isEmpty() -> Box(
                Modifier.fillMaxWidth().padding(40.dp),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            list.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.WorkOutline,
                title = "No jobs found",
                message = "Try adjusting your filters or search query",
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(list, key = { it.id }) { job ->
                    JobRow(
                        job = job,
                        showApplyButton = !ui.isCompany,
                        onClick = { onOpenJob(job.id) },
                        onApply = { onApply(job) },
                    )
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                }
            }
        }
    }
}

@Composable
private fun JobsTopBar(
    isCompany: Boolean,
    onOpenDrawer: () -> Unit,
    onPostJob: () -> Unit,
    onOpenCredits: () -> Unit,
    onOpenManage: () -> Unit,
) {
    val colors = LokipsTheme.colors
    var showMenu by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        DrawerAvatar(
            size = 30.dp,
            modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() },
        )
        Text(
            "Work",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Row(Modifier.align(Alignment.CenterEnd), verticalAlignment = Alignment.CenterVertically) {
            // "✦ Luxury" gradient entry (web Work header). Uses the hot-orange treatment.
            Text(
                "✦ Luxury",
                style = LokipsType.sans(13, FontWeight.Bold),
                color = Color.White,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(HotOrange)
                    .clickable { onOpenCredits() }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            )
            Spacer(Modifier.size(8.dp))
            Icon(
                Icons.Outlined.Settings, "Manage work", tint = colors.ink,
                modifier = Modifier.size(22.dp).clickable { onOpenManage() },
            )
            Box {
                Icon(
                    Icons.Filled.MoreVert, "More", tint = colors.ink,
                    modifier = Modifier.size(24.dp).clickable { showMenu = true },
                )
                DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                    // Individuals cannot post jobs, so the entry is company-only.
                    if (isCompany) {
                        DropdownMenuItem(
                            leadingIcon = { Icon(Icons.Outlined.Add, null, tint = colors.ink) },
                            text = { Text("Post a job", color = colors.ink) },
                            onClick = { showMenu = false; onPostJob() },
                        )
                    }
                    DropdownMenuItem(
                        leadingIcon = { Icon(Icons.Outlined.Settings, null, tint = colors.ink) },
                        text = { Text("Manage work", color = colors.ink) },
                        onClick = { showMenu = false; onOpenManage() },
                    )
                    DropdownMenuItem(
                        leadingIcon = { Icon(Icons.Filled.LocalFireDepartment, null, tint = HotOrange) },
                        text = { Text("✦ Luxury", color = colors.ink) },
                        onClick = { showMenu = false; onOpenCredits() },
                    )
                }
            }
        }
    }
}

@Composable
private fun SearchField(query: String, onQueryChange: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .clip(RoundedCornerShape(50))
            .background(colors.hover)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Outlined.Search, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) {
                Text("Search jobs", style = LokipsType.sans(15), color = colors.muted)
            }
            BasicTextField(
                value = query,
                onValueChange = onQueryChange,
                singleLine = true,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (query.isNotEmpty()) {
            Icon(
                Icons.Filled.Cancel, "Clear", tint = colors.muted,
                modifier = Modifier.size(18.dp).clickable { onQueryChange("") },
            )
        }
    }
}

@Composable
private fun FilterChips(
    modeFilter: JobMode?,
    typeFilter: JobType?,
    hotOnly: Boolean,
    onAll: () -> Unit,
    onToggleHot: () -> Unit,
    onToggleMode: (JobMode) -> Unit,
    onToggleType: (JobType) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Chip("All", isOn = modeFilter == null && typeFilter == null && !hotOnly, onClick = onAll)
        Chip("🔥 Hot", isOn = hotOnly, onClick = onToggleHot)
        JobMode.entries.forEach { mode ->
            Chip(modeLabel(mode), isOn = modeFilter == mode, onClick = { onToggleMode(mode) })
        }
        jobTypeOrder.forEach { type ->
            Chip(typeLabel(type), isOn = typeFilter == type, onClick = { onToggleType(type) })
        }
    }
}

@Composable
private fun Chip(title: String, isOn: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        text = title,
        style = LokipsType.sans(13, FontWeight.SemiBold),
        color = if (isOn) colors.background else colors.ink,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (isOn) colors.ink else colors.hover)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 8.dp),
    )
}

@Composable
private fun JobRow(
    job: Job,
    showApplyButton: Boolean,
    onClick: () -> Unit,
    onApply: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (job.isHot) {
                Text(
                    "🔥 HOT JOB",
                    style = LokipsType.sans(10, FontWeight.Bold),
                    color = HotOrange,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(HotOrange.copy(alpha = 0.18f))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
            Spacer(Modifier.weight(1f))
            Text(RelativeTime.short(job.createdAt), fontSize = 11.sp, fontFamily = InterFamily, color = colors.muted)
        }
        Text(job.title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
        job.company?.takeIf { it.isNotEmpty() }?.let {
            Text(it, fontSize = 14.sp, fontFamily = InterFamily, color = colors.muted)
        }
        if (job.locationLine.isNotEmpty()) {
            Text(job.locationLine, fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
        }
        // 2-line description preview (web JobCard line-clamp-2).
        if (job.description.isNotEmpty()) {
            Text(
                job.description,
                style = LokipsType.sans(13),
                color = colors.muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            job.type?.let { JobPill(typeLabel(it), PillBlue) }
            job.salary?.takeIf { it.isNotEmpty() }?.let { JobPill(it, PillGreen) }
        }
        // Tag chips — up to 5 (web JobCard tags.slice(0, 5)).
        if (job.tags.isNotEmpty()) {
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                job.tags.take(5).forEach { tag ->
                    Text(
                        tag,
                        style = LokipsType.sans(11, FontWeight.Medium),
                        color = colors.ink,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.hover)
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }
        }
        // Inline "Apply →" quick-action (hidden for company accounts, web showApplyButton).
        // Already applied → a dead "✓ Applied [· Shortlisted]" pill instead: the
        // row must never offer a second application (client 2026-08-11).
        if (showApplyButton) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                if (job.hasApplied) {
                    Text(
                        "✓ ${job.appliedLabel}",
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = colors.success,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.success.copy(alpha = 0.12f))
                            .padding(horizontal = 16.dp, vertical = 7.dp),
                    )
                } else {
                    Text(
                        "Apply →",
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = Color.White,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.blue)
                            .clickable { onApply() }
                            .padding(horizontal = 16.dp, vertical = 7.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun JobPill(text: String, color: Color) {
    Text(
        text = text,
        style = LokipsType.sans(11, FontWeight.SemiBold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.12f))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

// Shared pill colors across Jobs screens (match iOS .blue / .green / .purple).
internal val PillBlue = Color(0xFF1D9BF0)
internal val PillGreen = Color(0xFF00BA7C)
internal val PillPurple = Color(0xFF7856FF)

/** Web parity: mode labels "Remote"/"Hybrid"/"On-site" (Work.tsx PostJob select). */
internal fun modeLabel(mode: JobMode): String = when (mode) {
    JobMode.REMOTE -> "Remote"
    JobMode.HYBRID -> "Hybrid"
    JobMode.ONSITE -> "On-site"
}

internal fun typeLabel(type: JobType): String = when (type) {
    JobType.FULL_TIME -> "Full-time"
    JobType.PART_TIME -> "Part-time"
    JobType.CONTRACT -> "Contract"
    JobType.INTERNSHIP -> "Internship"
}

/**
 * Display order for job-type chips/pickers — matches the web ordering
 * (Full-time, Part-time, Internship, Contract) rather than raw `enum entries`.
 */
internal val jobTypeOrder: List<JobType> = listOf(
    JobType.FULL_TIME,
    JobType.PART_TIME,
    JobType.INTERNSHIP,
    JobType.CONTRACT,
)

@HiltViewModel
class JobsListViewModel @Inject constructor(
    private val jobRepository: JobRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val jobs: List<Job> = emptyList(),
        val query: String = "",
        val modeFilter: JobMode? = null,
        val typeFilter: JobType? = null,
        val hotOnly: Boolean = false,
        val isLoading: Boolean = false,
        val isCompany: Boolean = false,
    ) {
        /** `hotOnly` is a client-side filter — no refetch (matches iOS `visibleJobs`). */
        val visibleJobs: List<Job> get() = if (hotOnly) jobs.filter { it.isHot } else jobs
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: CoroutineJob? = null

    init {
        _ui.update { it.copy(isCompany = sessionManager.user?.type == UserType.COMPANY) }
        load()
    }

    fun onQueryChange(value: String) {
        _ui.update { it.copy(query = value) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(300)
            load()
        }
    }

    fun toggleMode(mode: JobMode) {
        _ui.update { it.copy(modeFilter = if (it.modeFilter == mode) null else mode) }
        load()
    }

    fun toggleType(type: JobType) {
        _ui.update { it.copy(typeFilter = if (it.typeFilter == type) null else type) }
        load()
    }

    /** Client-side only — no refetch. */
    fun toggleHot() {
        _ui.update { it.copy(hotOnly = !it.hotOnly) }
    }

    fun clearFilters() {
        _ui.update { it.copy(modeFilter = null, typeFilter = null, hotOnly = false) }
        load()
    }

    /**
     * Optimistic "I just applied" for one row — `GET /jobs` carries `hasApplied`,
     * but the list isn't refetched after the inline apply sheet closes.
     */
    fun markApplied(jobId: String) {
        _ui.update { state ->
            state.copy(
                jobs = state.jobs.map {
                    if (it.id == jobId) {
                        it.copy(hasApplied = true, applicationStatus = JobApplicationStatus.PENDING)
                    } else {
                        it
                    }
                },
            )
        }
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.jobs.isEmpty()) }
            val s = _ui.value
            val result = runCatching {
                jobRepository.list(
                    query = s.query.takeIf { it.isNotEmpty() },
                    mode = s.modeFilter,
                    type = s.typeFilter,
                )
            }.getOrNull()
            _ui.update { it.copy(jobs = result ?: it.jobs, isLoading = false) }
        }
    }
}
