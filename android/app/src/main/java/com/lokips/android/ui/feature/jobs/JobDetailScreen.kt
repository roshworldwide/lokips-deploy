package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.outlined.WorkOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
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
 * Job detail — port of iOS `JobDetailView`. VM-bound shell that collects state and
 * delegates to the stateless [JobDetailContent] (which the screenshot test renders
 * directly with a mock [Job]). Hosts the Apply sheet + the promote-confirm dialog.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobDetailScreen(
    jobId: String,
    onBack: () -> Unit,
    onOpenApplications: (String) -> Unit,
    onOpenCredits: () -> Unit = {},
    vm: JobDetailViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(jobId) { vm.load(jobId) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    var showMenu by remember { mutableStateOf(false) }
    var showApply by remember { mutableStateOf(false) }
    var showPromoteConfirm by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Job", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                if (ui.isPublisher && ui.job != null) {
                    Box {
                        IconButton(onClick = { showMenu = true }) { Icon(Icons.Filled.MoreVert, "More", tint = colors.ink) }
                        DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                            DropdownMenuItem(
                                leadingIcon = { Icon(Icons.Filled.Delete, null, tint = colors.error) },
                                text = { Text("Delete job", color = colors.error) },
                                onClick = {
                                    showMenu = false
                                    vm.delete { toast.show("Job deleted", Icons.Filled.Delete, colors.error); onBack() }
                                },
                            )
                        }
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        val job = ui.job
        when {
            job != null -> JobDetailContent(
                job = job,
                isPublisher = ui.isPublisher,
                isPromoting = ui.isPromoting,
                onPromote = { showPromoteConfirm = true },
                onViewApplications = { onOpenApplications(job.id) },
                onApply = { showApply = true },
            )

            ui.isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            else -> EmptyStateView(
                icon = Icons.Outlined.WorkOutline,
                title = "Couldn't load job",
                message = ui.error,
            )
        }
    }

    val detailJob = ui.job
    if (showApply && detailJob != null) {
        ApplyJobScreen(
            job = detailJob,
            onDismiss = { showApply = false },
            onApplied = { vm.markApplied() },
            // 409 — an application already existed. Re-read the job so the footer
            // shows the server's truth (status included), not our stale guess.
            onAlreadyApplied = { vm.refresh() },
            onOpenCredits = onOpenCredits,
        )
    }

    if (showPromoteConfirm) {
        AlertDialog(
            onDismissRequest = { showPromoteConfirm = false },
            title = { Text("Promote this job?", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            text = { Text("Hot jobs appear at the top of /work for 7 days.", style = LokipsType.sans(15), color = colors.muted) },
            confirmButton = {
                TextButton(onClick = {
                    showPromoteConfirm = false
                    vm.promote { toast.show("Job promoted for 7 days", Icons.Filled.LocalFireDepartment, HotOrange) }
                }) { Text("Use 1 hot-job credit", color = colors.blue) }
            },
            dismissButton = {
                TextButton(onClick = { showPromoteConfirm = false }) { Text("Cancel", color = colors.muted) }
            },
            containerColor = colors.surface,
        )
    }
}

/**
 * STATELESS job-detail body — every datum and event arrives as a param so the
 * screenshot test can render it directly with a mock [Job]. No VM / repo access.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun JobDetailContent(
    job: Job,
    isPublisher: Boolean,
    isPromoting: Boolean,
    onPromote: () -> Unit,
    onViewApplications: () -> Unit,
    onApply: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (job.isHot) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(HotOrange.copy(alpha = 0.15f))
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Filled.LocalFireDepartment, null, tint = HotOrange, modifier = Modifier.size(14.dp))
                Text("🔥 HOT JOB", style = LokipsType.sans(12, FontWeight.Bold), color = HotOrange)
            }
        }

        Text(job.title, style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
        job.company?.takeIf { it.isNotEmpty() }?.let {
            Text(it, style = LokipsType.sans(16), color = colors.ink)
        }
        if (job.locationLine.isNotEmpty()) {
            Text(job.locationLine, style = LokipsType.sans(14), color = colors.muted)
        }

        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            job.type?.let { DetailPill(typeLabel(it), PillBlue) }
            job.salary?.takeIf { it.isNotEmpty() }?.let { DetailPill(it, PillGreen) }
            job.experience?.takeIf { it.isNotEmpty() }?.let { DetailPill(it, PillPurple) }
        }

        if (job.description.isNotEmpty()) {
            HorizontalDivider(color = colors.border, modifier = Modifier.padding(vertical = 4.dp))
            Text("About the role", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.muted)
            Text(job.description, style = LokipsType.sans(15), color = colors.ink)
        }

        if (job.skills.isNotEmpty()) {
            HorizontalDivider(color = colors.border, modifier = Modifier.padding(vertical = 4.dp))
            Text("Skills", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.muted)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                job.skills.forEach { skill ->
                    Text(
                        skill,
                        style = LokipsType.sans(12, FontWeight.Medium),
                        color = colors.ink,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.hover)
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    )
                }
            }
        }

        Spacer(Modifier.size(8.dp))
        ActionFooter(
            job = job,
            isPublisher = isPublisher,
            isPromoting = isPromoting,
            onPromote = onPromote,
            onViewApplications = onViewApplications,
            onApply = onApply,
        )
    }
}

@Composable
private fun ActionFooter(
    job: Job,
    isPublisher: Boolean,
    isPromoting: Boolean,
    onPromote: () -> Unit,
    onViewApplications: () -> Unit,
    onApply: () -> Unit,
) {
    val colors = LokipsTheme.colors
    when {
        isPublisher -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!job.isHot) {
                FooterButton(
                    text = "Promote",
                    icon = Icons.Filled.LocalFireDepartment,
                    filled = true,
                    background = HotOrange,
                    isLoading = isPromoting,
                    enabled = !isPromoting,
                    modifier = Modifier.weight(1f),
                    onClick = onPromote,
                )
            }
            FooterButton(
                text = "Applications",
                icon = Icons.Filled.Inbox,
                filled = false,
                modifier = Modifier.weight(1f),
                onClick = onViewApplications,
            )
        }

        // Applied already: a dead, informative state. There is no withdraw
        // affordance any more — an application can never be taken back, which is
        // exactly what keeps a second one impossible (client 2026-08-11).
        job.hasApplied -> AppliedFooter(job)

        else -> FooterButton(
            text = "Apply for this position",
            icon = null,
            filled = true,
            background = colors.blue,
            onClick = onApply,
        )
    }
}

/**
 * "✅ Applied" / "✅ Applied · Shortlisted" — NOT a button: no click target, no
 * ripple, so the same job can't be applied to twice from here.
 */
@Composable
private fun AppliedFooter(job: Job) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(50))
                .background(colors.success.copy(alpha = 0.12f))
                .border(1.dp, colors.success.copy(alpha = 0.35f), RoundedCornerShape(50))
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(Icons.Filled.Check, null, tint = colors.success, modifier = Modifier.size(16.dp))
            Spacer(Modifier.size(6.dp))
            Text(
                job.appliedLabel,
                style = LokipsType.sans(15, FontWeight.SemiBold),
                color = colors.success,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(
            "You can only apply once — applications can't be withdrawn.",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
    }
}

@Composable
private fun FooterButton(
    text: String,
    icon: ImageVector?,
    filled: Boolean,
    modifier: Modifier = Modifier,
    background: Color = LokipsTheme.colors.blue,
    isLoading: Boolean = false,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val fg = if (filled) Color.White else colors.ink
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(50))
            .background(if (filled) background else colors.hover)
            .let { if (!filled) it.border(1.dp, colors.border, RoundedCornerShape(50)) else it }
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (isLoading) {
            CircularProgressIndicator(color = fg, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            if (icon != null) {
                Icon(icon, null, tint = fg, modifier = Modifier.size(15.dp))
                Spacer(Modifier.size(6.dp))
            }
            Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun DetailPill(text: String, color: Color) {
    Text(
        text = text,
        style = LokipsType.sans(12, FontWeight.SemiBold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.12f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@HiltViewModel
class JobDetailViewModel @Inject constructor(
    private val jobRepository: JobRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val job: Job? = null,
        val isPublisher: Boolean = false,
        val isLoading: Boolean = false,
        val isPromoting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var loaded = false
    private var jobId: String? = null

    fun load(jobId: String) {
        this.jobId = jobId
        if (loaded) return
        loaded = true
        fetch(jobId)
    }

    /** Re-read the job — used after a 409 so the footer settles on server truth. */
    fun refresh() {
        jobId?.let { fetch(it) }
    }

    /**
     * `GET /jobs/:id` carries the viewer's own `hasApplied` / `applicationStatus`,
     * so the old cross-reference against `/me/applications` (one extra round trip,
     * and blind to the status) is gone.
     */
    private fun fetch(jobId: String) {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val job = runCatching { jobRepository.fetch(jobId) }.getOrNull()
            _ui.update {
                it.copy(
                    job = job ?: it.job,
                    isPublisher = job != null && job.publisherId == sessionManager.user?.id,
                    isLoading = false,
                    error = if (job == null && it.job == null) "Couldn't load job" else null,
                )
            }
        }
    }

    /** Optimistic post-apply state; the next [refresh] replaces it with server truth. */
    fun markApplied() {
        _ui.update {
            it.copy(job = it.job?.copy(hasApplied = true, applicationStatus = JobApplicationStatus.PENDING))
        }
    }

    fun promote(onPromoted: () -> Unit) {
        val jobId = _ui.value.job?.id ?: return
        viewModelScope.launch {
            _ui.update { it.copy(isPromoting = true) }
            val ok = runCatching { jobRepository.promote(jobId) }.isSuccess
            if (ok) {
                _ui.update { it.copy(isPromoting = false, job = it.job?.copy(isHot = true)) }
                onPromoted()
            } else {
                _ui.update { it.copy(isPromoting = false) }
            }
        }
    }

    fun delete(onDeleted: () -> Unit) {
        val jobId = _ui.value.job?.id ?: return
        viewModelScope.launch {
            val ok = runCatching { jobRepository.delete(jobId) }.isSuccess
            if (ok) onDeleted()
        }
    }
}
