package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.JobApplicationRow
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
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
 * Publisher's inbox of applications for one job — port of iOS `JobApplicationsView`.
 * Hot applicants surface at the top (server orders by is_hot DESC, applied_at ASC).
 * Each row taps through to the applicant's profile; status controls below each row.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobApplicationsScreen(
    jobId: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    vm: JobApplicationsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(jobId) { vm.load(jobId) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    JobApplicationsContent(
        applications = ui.applications,
        isLoading = ui.isLoading,
        updating = ui.updating,
        onBack = onBack,
        onAskAi = { toast.show("AI screening is coming soon", Icons.Outlined.AutoAwesome, HotOrange) },
        onOpenProfile = onOpenProfile,
        onSetStatus = { app, status -> vm.setStatus(app, status) { toast.show("Couldn't update status. Try again.") } },
    )
}

/**
 * STATELESS applications-inbox body — top bar, status filter chips, and the applicant
 * rows with their status controls. All data arrives via params so the screenshot test
 * can render it directly with mock [JobApplicationRow]s (no VM / Hilt host).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun JobApplicationsContent(
    applications: List<JobApplicationRow>,
    isLoading: Boolean,
    updating: String?,
    onBack: () -> Unit,
    onAskAi: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onSetStatus: (JobApplicationRow, JobApplicationStatus) -> Unit,
) {
    val colors = LokipsTheme.colors

    // Status filter — null = "All Applications" (web filter buttons row).
    var filter by remember { mutableStateOf<JobApplicationStatus?>(null) }
    val filtered = applications.filter { filter == null || it.status == filter }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Applications", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                // "✨ Ask AI" — AI screening affordance (parity with web; coming soon).
                Row(
                    modifier = Modifier
                        .padding(end = 12.dp)
                        .clip(RoundedCornerShape(50))
                        .background(HotOrange)
                        .clickable { onAskAi() }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.AutoAwesome, null, tint = Color.White, modifier = Modifier.size(14.dp))
                    Text("Ask AI", style = LokipsType.sans(13, FontWeight.Bold), color = Color.White, modifier = Modifier.padding(start = 4.dp))
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        if (applications.isNotEmpty()) {
            StatusFilterRow(selected = filter, onSelect = { filter = it })
            HorizontalDivider(color = colors.border)
        }

        when {
            isLoading && applications.isEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            applications.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.Inbox,
                title = "No applications yet",
                message = "When candidates apply, they'll show up here.",
            )

            filtered.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.Inbox,
                title = "No ${filterName(filter)} applications",
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                item {
                    val n = filtered.size
                    Text(
                        "$n ${if (n == 1) "application" else "applications"}",
                        style = LokipsType.sans(13, FontWeight.SemiBold),
                        color = colors.muted,
                        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp),
                    )
                }
                items(filtered, key = { it.applicantId }) { app ->
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        ApplicantRow(app = app, onClick = { onOpenProfile(app.username) })
                        StatusControls(
                            app = app,
                            updating = updating == app.applicantId,
                            enabled = updating == null,
                            onSetStatus = { status -> onSetStatus(app, status) },
                        )
                    }
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                }
            }
        }
    }
}

/** Human name for the empty-state / matches the web filter button labels. */
private fun filterName(status: JobApplicationStatus?): String = when (status) {
    null -> "All"
    JobApplicationStatus.SHORTLISTED -> "shortlisted"
    JobApplicationStatus.ACCEPTED -> "accepted"
    JobApplicationStatus.REJECTED -> "rejected"
    JobApplicationStatus.PENDING -> "pending"
}

/** Filter chips: All Applications / Shortlisted / Accepted / Rejected (web Work.tsx). */
@Composable
private fun StatusFilterRow(selected: JobApplicationStatus?, onSelect: (JobApplicationStatus?) -> Unit) {
    val options: List<Pair<String, JobApplicationStatus?>> = listOf(
        "All Applications" to null,
        "Shortlisted" to JobApplicationStatus.SHORTLISTED,
        "Accepted" to JobApplicationStatus.ACCEPTED,
        "Rejected" to JobApplicationStatus.REJECTED,
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val colors = LokipsTheme.colors
        options.forEach { (label, status) ->
            val isOn = selected == status
            Text(
                text = label,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (isOn) colors.background else colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (isOn) colors.ink else colors.hover)
                    .clickable { onSelect(status) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun ApplicantRow(app: JobApplicationRow, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().clickable { onClick() },
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(app.name, app.avatar, size = 40.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (app.isHot) {
                    Icon(Icons.Filled.LocalFireDepartment, null, tint = HotOrange, modifier = Modifier.size(14.dp))
                }
                Text(app.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
            }
            Text("@${app.username}", fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted)
            app.coverNote?.takeIf { it.isNotEmpty() }?.let {
                Text(
                    it,
                    style = LokipsType.sans(13),
                    color = colors.ink,
                    maxLines = 3,
                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
            Text(
                RelativeTime.short(app.appliedAt),
                fontSize = 11.sp, fontFamily = InterFamily, color = colors.muted,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
    }
}

@Composable
private fun StatusControls(
    app: JobApplicationRow,
    updating: Boolean,
    enabled: Boolean,
    onSetStatus: (JobApplicationStatus) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        StatusButton("Shortlist", JobApplicationStatus.SHORTLISTED, app.status, HotOrange, enabled, onSetStatus)
        StatusButton("Accept", JobApplicationStatus.ACCEPTED, app.status, colors.success, enabled, onSetStatus)
        StatusButton("Reject", JobApplicationStatus.REJECTED, app.status, colors.error, enabled, onSetStatus)
        if (updating) {
            CircularProgressIndicator(color = colors.muted, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
private fun StatusButton(
    label: String,
    status: JobApplicationStatus,
    current: JobApplicationStatus,
    color: Color,
    enabled: Boolean,
    onSetStatus: (JobApplicationStatus) -> Unit,
) {
    val active = current == status
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (active) color else color.copy(alpha = 0.12f))
            .clickable(enabled = enabled) { onSetStatus(status) }
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        if (active) {
            Icon(Icons.Filled.Check, null, tint = Color.White, modifier = Modifier.size(11.dp))
        }
        Text(label, style = LokipsType.sans(12, FontWeight.SemiBold), color = if (active) Color.White else color)
    }
}

@HiltViewModel
class JobApplicationsViewModel @Inject constructor(
    private val jobRepository: JobRepository,
) : ViewModel() {

    data class UiState(
        val applications: List<JobApplicationRow> = emptyList(),
        val isLoading: Boolean = false,
        val updating: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var jobId: String? = null
    private var loaded = false

    fun load(jobId: String) {
        this.jobId = jobId
        if (loaded) return
        loaded = true
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val result = runCatching { jobRepository.applications(jobId) }.getOrNull()
            _ui.update { it.copy(applications = result ?: it.applications, isLoading = false) }
        }
    }

    fun setStatus(app: JobApplicationRow, status: JobApplicationStatus, onError: () -> Unit) {
        val job = jobId ?: return
        if (_ui.value.updating != null) return
        viewModelScope.launch {
            _ui.update { it.copy(updating = app.applicantId) }
            val ok = runCatching {
                jobRepository.updateApplicationStatus(jobId = job, applicantId = app.applicantId, status = status)
            }.isSuccess
            if (ok) {
                _ui.update { state ->
                    val updated = state.applications.map {
                        if (it.applicantId == app.applicantId) it.copy(status = status) else it
                    }
                    state.copy(applications = updated, updating = null)
                }
            } else {
                _ui.update { it.copy(updating = null) }
                onError()
            }
        }
    }
}
