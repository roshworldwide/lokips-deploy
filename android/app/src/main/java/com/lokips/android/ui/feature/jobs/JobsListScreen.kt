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
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobMode
import com.lokips.android.data.model.JobType
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.ui.components.EmptyStateView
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
    viewModel: JobsListViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        JobsTopBar(onOpenDrawer = onOpenDrawer, onPostJob = onPostJob, onOpenCredits = onOpenCredits)

        SearchField(query = ui.query, onQueryChange = viewModel::onQueryChange)
        FilterChips(
            modeFilter = ui.modeFilter,
            typeFilter = ui.typeFilter,
            hotOnly = ui.hotOnly,
            onAll = viewModel::clearFilters,
            onToggleHot = viewModel::toggleHot,
            onToggleMode = viewModel::toggleMode,
            onToggleType = viewModel::toggleType,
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
                title = "No jobs match these filters",
                message = "Try clearing a filter or searching for something else.",
                actionLabel = "Clear filters",
                onAction = viewModel::clearFilters,
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(list, key = { it.id }) { job ->
                    JobRow(job = job, onClick = { onOpenJob(job.id) })
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                }
            }
        }
    }
}

@Composable
private fun JobsTopBar(onOpenDrawer: () -> Unit, onPostJob: () -> Unit, onOpenCredits: () -> Unit) {
    val colors = LokipsTheme.colors
    var showMenu by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        Icon(
            Icons.Filled.Menu, "Open navigation", tint = colors.ink,
            modifier = Modifier.align(Alignment.CenterStart).size(26.dp).clickable { onOpenDrawer() },
        )
        Text(
            "Work",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Box(Modifier.align(Alignment.CenterEnd)) {
            Icon(
                Icons.Filled.MoreVert, "More", tint = colors.ink,
                modifier = Modifier.size(24.dp).clickable { showMenu = true },
            )
            DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                DropdownMenuItem(
                    leadingIcon = { Icon(Icons.Outlined.Add, null, tint = colors.ink) },
                    text = { Text("Post a job", color = colors.ink) },
                    onClick = { showMenu = false; onPostJob() },
                )
                DropdownMenuItem(
                    leadingIcon = { Icon(Icons.Filled.LocalFireDepartment, null, tint = HotOrange) },
                    text = { Text("Buy credits", color = colors.ink) },
                    onClick = { showMenu = false; onOpenCredits() },
                )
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
        JobType.entries.forEach { type ->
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
private fun JobRow(job: Job, onClick: () -> Unit) {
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
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            job.type?.let { JobPill(typeLabel(it), PillBlue) }
            job.salary?.takeIf { it.isNotEmpty() }?.let { JobPill(it, PillGreen) }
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

/** SF Symbol parity: iOS shows `JobMode.rawValue.capitalized` ("Remote"/"Hybrid"/"Onsite"). */
internal fun modeLabel(mode: JobMode): String = when (mode) {
    JobMode.REMOTE -> "Remote"
    JobMode.HYBRID -> "Hybrid"
    JobMode.ONSITE -> "Onsite"
}

internal fun typeLabel(type: JobType): String = when (type) {
    JobType.FULL_TIME -> "Full-time"
    JobType.PART_TIME -> "Part-time"
    JobType.CONTRACT -> "Contract"
    JobType.INTERNSHIP -> "Internship"
}

@HiltViewModel
class JobsListViewModel @Inject constructor(
    private val jobRepository: JobRepository,
) : ViewModel() {

    data class UiState(
        val jobs: List<Job> = emptyList(),
        val query: String = "",
        val modeFilter: JobMode? = null,
        val typeFilter: JobType? = null,
        val hotOnly: Boolean = false,
        val isLoading: Boolean = false,
    ) {
        /** `hotOnly` is a client-side filter — no refetch (matches iOS `visibleJobs`). */
        val visibleJobs: List<Job> get() = if (hotOnly) jobs.filter { it.isHot } else jobs
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: CoroutineJob? = null

    init { load() }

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
