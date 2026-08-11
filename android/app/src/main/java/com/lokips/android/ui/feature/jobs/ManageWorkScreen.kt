package com.lokips.android.ui.feature.jobs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.WorkOutline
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
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.model.UserType
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * "Manage Work" — port of the web `ManageWorkPage` (Work.tsx). Two tabs:
 *  • "My Job Posts (N)" — jobs published by the current user; each taps through
 *    to that job's applicant inbox ([JobApplicationsScreen]).
 *  • "Applied Jobs (N)" — (non-company users) every job the user applied to with a
 *    status pill and applied-time.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ManageWorkScreen(
    onBack: () -> Unit,
    onOpenApplications: (String) -> Unit,
    vm: ManageWorkViewModel = hiltViewModel(),
) {
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()

    ManageWorkContent(
        tab = ui.tab,
        myJobs = ui.myJobs,
        appliedJobs = ui.appliedJobs,
        isCompany = ui.isCompany,
        isLoading = ui.isLoading,
        onBack = onBack,
        onSelectTab = vm::selectTab,
        onOpenApplications = onOpenApplications,
    )
}

/**
 * STATELESS Manage-Work body — top bar, the Posts/Applied tab chips, and whichever
 * list the selected tab shows. All data arrives via params so the screenshot test
 * can render it directly with mock jobs (no VM / Hilt host).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ManageWorkContent(
    tab: ManageWorkViewModel.Tab,
    myJobs: List<Job>,
    appliedJobs: List<ManageWorkViewModel.AppliedItem>,
    isCompany: Boolean,
    isLoading: Boolean,
    onBack: () -> Unit,
    onSelectTab: (ManageWorkViewModel.Tab) -> Unit,
    onOpenApplications: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Manage Work", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        // Tabs
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Individuals can't post jobs; companies can't apply. Each account
            // type therefore only sees the half that applies to it.
            if (isCompany) {
                TabChip(
                    label = "My Job Posts (${myJobs.size})",
                    isOn = tab == ManageWorkViewModel.Tab.POSTS,
                    onClick = { onSelectTab(ManageWorkViewModel.Tab.POSTS) },
                )
            }
            if (!isCompany) {
                TabChip(
                    label = "Applied Jobs (${appliedJobs.size})",
                    isOn = tab == ManageWorkViewModel.Tab.APPLIED,
                    onClick = { onSelectTab(ManageWorkViewModel.Tab.APPLIED) },
                )
            }
        }
        HorizontalDivider(color = colors.border)

        when {
            isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            tab == ManageWorkViewModel.Tab.POSTS -> {
                if (myJobs.isEmpty()) {
                    EmptyStateView(
                        icon = Icons.Outlined.WorkOutline,
                        title = "No jobs posted yet",
                        message = "Post a job from the Work tab to see it here.",
                    )
                } else {
                    LazyColumn(Modifier.fillMaxSize()) {
                        items(myJobs, key = { it.id }) { job ->
                            MyPostRow(job = job, onClick = { onOpenApplications(job.id) })
                            HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                        }
                    }
                }
            }

            else -> {
                if (appliedJobs.isEmpty()) {
                    EmptyStateView(
                        icon = Icons.Outlined.WorkOutline,
                        title = "No applications yet",
                        message = "Start applying to jobs to see them here",
                    )
                } else {
                    LazyColumn(Modifier.fillMaxSize()) {
                        items(appliedJobs, key = { it.jobId }) { app ->
                            AppliedRow(app = app)
                            HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TabChip(label: String, isOn: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    // Active = a soft, frosted brand-blue pill on the white ground (not a stark
    // black/white flip); inactive = a light hover chip with muted text.
    Text(
        text = label,
        style = LokipsType.sans(13, FontWeight.SemiBold),
        color = if (isOn) colors.blue else colors.muted,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (isOn) colors.blue.copy(alpha = 0.14f) else colors.hover)
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 8.dp),
    )
}

@Composable
private fun MyPostRow(job: Job, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(job.title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
            Text(
                "Posted ${RelativeTime.short(job.createdAt)}",
                fontSize = 13.sp, fontFamily = InterFamily, color = colors.muted,
            )
        }
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun AppliedRow(app: ManageWorkViewModel.AppliedItem) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(app.title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
        app.company?.takeIf { it.isNotEmpty() }?.let {
            Text(it, fontSize = 14.sp, fontFamily = InterFamily, color = colors.muted)
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            StatusBadge(app.status)
            Spacer(Modifier.weight(1f))
            Text(
                "Applied ${RelativeTime.short(app.appliedAt)}",
                fontSize = 11.sp, fontFamily = InterFamily, color = colors.muted,
            )
        }
    }
}

@Composable
private fun StatusBadge(status: JobApplicationStatus) {
    val (label, color) = when (status) {
        JobApplicationStatus.PENDING -> "⏳ Under Review" to PillBlue
        JobApplicationStatus.SHORTLISTED -> "⭐ Shortlisted" to HotOrange
        JobApplicationStatus.ACCEPTED -> "✅ Accepted" to PillGreen
        JobApplicationStatus.REJECTED -> "❌ Rejected" to Color(0xFFF4212E)
    }
    Text(
        label,
        style = LokipsType.sans(11, FontWeight.SemiBold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.12f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@HiltViewModel
class ManageWorkViewModel @Inject constructor(
    private val jobRepository: JobRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    enum class Tab { POSTS, APPLIED }

    /** A job the current user applied to (title/company resolved from the job row). */
    data class AppliedItem(
        val jobId: String,
        val title: String,
        val company: String?,
        val status: JobApplicationStatus,
        val appliedAt: Long,
    )

    data class UiState(
        val tab: Tab = Tab.POSTS,
        val myJobs: List<Job> = emptyList(),
        val appliedJobs: List<AppliedItem> = emptyList(),
        val isCompany: Boolean = false,
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var loaded = false

    fun selectTab(tab: Tab) {
        _ui.update { it.copy(tab = tab) }
    }

    fun load() {
        if (loaded) return
        loaded = true
        val userId = sessionManager.user?.id
        val company = sessionManager.user?.type == UserType.COMPANY
        // Individuals have no "My Job Posts" tab, so land them on Applied Jobs.
        _ui.update { it.copy(isLoading = true, isCompany = company, tab = if (company) Tab.POSTS else Tab.APPLIED) }
        viewModelScope.launch {
            val myJobs = if (userId == null) emptyList() else runCatching {
                jobRepository.list(publisherId = userId)
            }.getOrDefault(emptyList())

            // The applied-jobs list needs each job's title/company; /me/applications
            // returns only jobId/status/appliedAt, so resolve the jobs in parallel.
            val applications = runCatching { jobRepository.myApplications() }.getOrDefault(emptyList())
            val applied = applications.map { appn ->
                async {
                    val job = runCatching { jobRepository.fetch(appn.jobId) }.getOrNull()
                    AppliedItem(
                        jobId = appn.jobId,
                        title = job?.title ?: "Job",
                        company = job?.company,
                        status = appn.status,
                        appliedAt = appn.appliedAt,
                    )
                }
            }.awaitAll()

            _ui.update { it.copy(myJobs = myJobs, appliedJobs = applied, isLoading = false) }
        }
    }
}
