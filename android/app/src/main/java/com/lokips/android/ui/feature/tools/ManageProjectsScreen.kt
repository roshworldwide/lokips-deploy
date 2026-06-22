package com.lokips.android.ui.feature.tools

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Cached
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.outlined.MailOutline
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
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.IncomingCollabRequest
import com.lokips.android.data.model.MyCollaborations
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.ToolVersion
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.components.UserAvatar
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
 * Manage Projects — owner dashboard for published tools + collaboration, port of
 * iOS `ManageProjectsView`. Segmented tabs: My Tools · Requests · Versions ·
 * Collaborating. Pushed screen → back arrow.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ManageProjectsScreen(
    onBack: () -> Unit,
    onOpenTool: (String) -> Unit,
    onPublish: () -> Unit,
    vm: ManageProjectsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()
    var uploadFor by remember { mutableStateOf<Tool?>(null) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Manage Projects", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                IconButton(onClick = onPublish) { Icon(Icons.Filled.Add, "New", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        SegmentedTabs(
            selected = ui.tab,
            requestCount = ui.collabs?.incoming?.size ?: 0,
            versionCount = ui.pendingVersions.size,
            onSelect = vm::selectTab,
        )
        HorizontalDivider(color = colors.border)

        if (ui.isLoading && ui.myTools.isEmpty() && ui.collabs == null) {
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }
        } else {
            LazyColumn(Modifier.fillMaxSize()) {
                when (ui.tab) {
                    ManageTab.MINE -> myToolsTab(ui.myTools, onOpenTool, onPublish)
                    ManageTab.REQUESTS -> requestsTab(ui.collabs?.incoming ?: emptyList(), vm)
                    ManageTab.VERSIONS -> versionsTab(ui.pendingVersions, ui.versionHistory, vm)
                    ManageTab.COLLAB -> collabTab(ui.collabs?.collaborating ?: emptyList(), ui.myUploadsByTool, onOpenTool, onUpload = { uploadFor = it })
                }
            }
        }
    }

    uploadFor?.let { tool ->
        UploadVersionSheet(
            tool = tool,
            onDismiss = { uploadFor = null },
            onUploaded = { uploadFor = null; vm.load(force = true) },
        )
    }
}

// MARK: - Tabs (LazyListScope extensions)

private fun androidx.compose.foundation.lazy.LazyListScope.myToolsTab(
    tools: List<Tool>,
    onOpenTool: (String) -> Unit,
    onPublish: () -> Unit,
) {
    if (tools.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Filled.Public,
                title = "No Live Projects",
                message = "You haven't published any projects to Web Network yet.",
                actionLabel = "Publish Your First Project",
                onAction = onPublish,
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        items(tools, key = { it.id }) { tool ->
            ToolRow(
                tool = tool,
                badge = if (tool.isPublished) "Live" else "Private",
                live = tool.isPublished,
                onClick = { onOpenTool(tool.id) },
            )
            HorizontalDivider(color = LokipsTheme.colors.border)
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.requestsTab(
    reqs: List<IncomingCollabRequest>,
    vm: ManageProjectsViewModel,
) {
    if (reqs.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Outlined.MailOutline,
                title = "No Pending Requests",
                message = "Collaboration requests on your tools show up here.",
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        items(reqs, key = { it.requestId }) { req ->
            RequestRow(req, onAccept = { vm.accept(req) }, onReject = { vm.reject(req) })
            HorizontalDivider(color = LokipsTheme.colors.border)
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.versionsTab(
    pending: List<ToolVersion>,
    history: List<ToolVersion>,
    vm: ManageProjectsViewModel,
) {
    if (pending.isEmpty() && history.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Filled.Cached,
                title = "No Version Updates",
                message = "Version submissions from collaborators show up here.",
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        if (pending.isNotEmpty()) {
            item { SectionHeader("Pending review") }
            items(pending, key = { it.id }) { v ->
                VersionRow(v, showActions = true, onApprove = { vm.approve(v) }, onReject = { vm.rejectVersion(v) })
                HorizontalDivider(color = LokipsTheme.colors.border)
            }
        }
        if (history.isNotEmpty()) {
            item { SectionHeader("History") }
            items(history, key = { it.id }) { v ->
                VersionRow(v, showActions = false, onApprove = {}, onReject = {})
                HorizontalDivider(color = LokipsTheme.colors.border)
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.collabTab(
    tools: List<Tool>,
    uploadsByTool: Map<String, List<ToolVersion>>,
    onOpenTool: (String) -> Unit,
    onUpload: (Tool) -> Unit,
) {
    if (tools.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Filled.Group,
                title = "No Collaboration Tasks",
                message = "Tools you collaborate on appear here.",
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        items(tools, key = { it.id }) { tool ->
            CollabRow(tool, uploadsByTool[tool.id].orEmpty(), onOpen = { onOpenTool(tool.id) }, onUpload = { onUpload(tool) })
            HorizontalDivider(color = LokipsTheme.colors.border)
        }
    }
}

// MARK: - Rows / pieces

@Composable
private fun SegmentedTabs(
    selected: ManageTab,
    requestCount: Int,
    versionCount: Int,
    onSelect: (ManageTab) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(12.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(colors.hover)
            .padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        ManageTab.entries.forEach { tab ->
            val isSel = selected == tab
            val badge = when (tab) {
                ManageTab.REQUESTS -> requestCount
                ManageTab.VERSIONS -> versionCount
                else -> 0
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (isSel) colors.background else Color.Transparent)
                    .clickable { onSelect(tab) }
                    .padding(vertical = 7.dp),
                contentAlignment = Alignment.Center,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        tab.label,
                        style = LokipsType.sans(12, if (isSel) FontWeight.SemiBold else FontWeight.Normal),
                        color = if (isSel) colors.ink else colors.muted,
                        maxLines = 1,
                    )
                    if (badge > 0) {
                        Box(
                            modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.blue).padding(horizontal = 5.dp, vertical = 1.dp),
                        ) {
                            Text("$badge", style = LokipsType.sans(9, FontWeight.Bold), color = Color.White)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ToolRow(tool: Tool, badge: String, live: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().clickable { onClick() }.padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(tool.name, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                Badge(badge, if (live) colors.success else colors.muted)
            }
            Text(tool.category ?: "", style = LokipsType.sans(13), color = colors.muted)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun RequestRow(req: IncomingCollabRequest, onAccept: () -> Unit, onReject: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UserAvatar(req.requester.name, req.requester.avatar, size = 36.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(req.requester.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                Text("wants to collaborate on ${req.toolName}", style = LokipsType.sans(13), color = colors.muted)
            }
        }
        if (!req.message.isNullOrEmpty()) {
            Text(req.message!!, style = LokipsType.sans(14), color = colors.ink)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            LokipsPillButton("Accept", onAccept, kind = PillKind.FILLED, height = 40.dp, modifier = Modifier.weight(1f))
            LokipsPillButton("Reject", onReject, kind = PillKind.OUTLINE, height = 40.dp, modifier = Modifier.weight(1f))
        }
    }
}

@Composable
private fun VersionRow(v: ToolVersion, showActions: Boolean, onApprove: () -> Unit, onReject: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UserAvatar(v.uploaderName ?: "User", v.uploaderAvatar, size = 32.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text("${v.uploaderName ?: "Someone"} · v${v.version}", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                Text(RelativeTime.short(v.createdAt), style = LokipsType.sans(12), color = colors.muted)
            }
            if (!showActions) StatusBadge(v.status)
        }
        if (!v.notes.isNullOrEmpty()) {
            Text(v.notes!!, style = LokipsType.sans(13), color = colors.muted)
        }
        if (showActions) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LokipsPillButton("Approve", onApprove, kind = PillKind.FILLED, height = 38.dp, modifier = Modifier.weight(1f))
                LokipsPillButton("Reject", onReject, kind = PillKind.OUTLINE, height = 38.dp, modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun CollabRow(
    tool: Tool,
    uploads: List<ToolVersion>,
    onOpen: () -> Unit,
    onUpload: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { onOpen() },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(tool.name, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                    Badge("Collaborator", colors.blue)
                }
                Text(tool.category ?: "", style = LokipsType.sans(13), color = colors.muted)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        uploads.forEach { v ->
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Filled.Description, null, tint = colors.muted, modifier = Modifier.size(12.dp))
                Text("v${v.version}", style = LokipsType.sans(13), color = colors.ink)
                Spacer(Modifier.weight(1f))
                StatusBadge(v.status)
            }
        }
        Row(
            modifier = Modifier.clickable { onUpload() }.padding(top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Filled.Description, null, tint = colors.blue, modifier = Modifier.size(16.dp))
            Text("Upload a version", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.blue)
        }
    }
}

@Composable
private fun Badge(text: String, color: Color) {
    Text(
        text,
        style = LokipsType.sans(10, FontWeight.Bold), color = color,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 2.dp),
    )
}

@Composable
private fun StatusBadge(status: String) {
    val colors = LokipsTheme.colors
    val (label, color) = when (status) {
        "approved" -> "✓ Approved" to colors.success
        "rejected" -> "✗ Rejected" to colors.error
        else -> "⏳ Pending" to colors.muted
    }
    Text(
        label,
        style = LokipsType.sans(11, FontWeight.SemiBold), color = color,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
private fun SectionHeader(text: String) {
    val colors = LokipsTheme.colors
    Text(
        text,
        style = LokipsType.sans(13, FontWeight.Bold), color = colors.muted,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
    )
}

/** A collaborator submits a new version of a tool — port of iOS `UploadVersionView`. */
@Composable
private fun UploadVersionSheet(
    tool: Tool,
    onDismiss: () -> Unit,
    onUploaded: () -> Unit,
    vm: UploadVersionViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    var version by remember { mutableStateOf("") }
    var fileUrl by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var isSubmitting by remember { mutableStateOf(false) }
    val canSubmit = version.trim().isNotEmpty() && !isSubmitting

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(colors.background)) {
            Row(
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Cancel", style = LokipsType.sans(16), color = colors.blue, modifier = Modifier.clickable { onDismiss() })
                Spacer(Modifier.weight(1f))
                Text("Upload version", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
                Spacer(Modifier.weight(1f))
                if (isSubmitting) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Text(
                        "Submit",
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = if (canSubmit) colors.blue else colors.muted,
                        modifier = Modifier.clickable(enabled = canSubmit) {
                            isSubmitting = true
                            vm.submit(
                                toolId = tool.id,
                                version = version.trim(),
                                notes = notes.trim().takeIf { it.isNotEmpty() },
                                fileUrl = fileUrl.trim().takeIf { it.isNotEmpty() },
                                onSuccess = {
                                    isSubmitting = false
                                    toast.show("Version submitted for review")
                                    onUploaded()
                                },
                                onError = {
                                    isSubmitting = false
                                    toast.show("Couldn't submit. Check the version + file URL.")
                                },
                            )
                        },
                    )
                }
            }
            HorizontalDivider(color = colors.border)
            Column(
                modifier = Modifier.fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("NEW VERSION OF ${tool.name.uppercase()}", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                SheetField(version, { version = it }, "Version (e.g. 1.2.0)")
                SheetField(fileUrl, { fileUrl = it }, "File URL (optional)")
                SheetField(notes, { notes = it }, "What changed?", minHeight = 90.dp)
                Text(
                    "The owner reviews your submission before it goes live.",
                    style = LokipsType.sans(13), color = colors.muted,
                )
            }
        }
    }
}

@Composable
private fun SheetField(value: String, onValueChange: (String) -> Unit, placeholder: String, minHeight: androidx.compose.ui.unit.Dp = 0.dp) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .let { if (minHeight > 0.dp) it.heightIn(min = minHeight) else it }
            .clip(RoundedCornerShape(8.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(8.dp))
            .padding(horizontal = 12.dp, vertical = 12.dp),
    ) {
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

enum class ManageTab(val label: String) {
    MINE("My Tools"),
    REQUESTS("Requests"),
    VERSIONS("Versions"),
    COLLAB("Collaborating"),
}

@HiltViewModel
class ManageProjectsViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val tab: ManageTab = ManageTab.MINE,
        val myTools: List<Tool> = emptyList(),
        val collabs: MyCollaborations? = null,
        val pendingVersions: List<ToolVersion> = emptyList(),
        val versionHistory: List<ToolVersion> = emptyList(),
        val myUploadsByTool: Map<String, List<ToolVersion>> = emptyMap(),
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private val meId: String get() = sessionManager.user?.id ?: ""
    private var loaded = false

    fun selectTab(tab: ManageTab) = _ui.update { it.copy(tab = tab) }

    fun load(force: Boolean = false) {
        if (loaded && !force) return
        loaded = true
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val tools = runCatching { toolRepository.list(ownerId = meId) }.getOrNull() ?: emptyList()
            val collab = runCatching { toolRepository.myCollaborations() }.getOrNull()

            // Aggregate version queues across owned tools.
            val ownedVersions = runCatching {
                tools.map { t -> async { runCatching { toolRepository.versions(t.id) }.getOrNull() ?: emptyList() } }.awaitAll()
            }.getOrNull()?.flatten() ?: emptyList()
            val pending = ownedVersions.filter { it.status == "pending" }.sortedByDescending { it.createdAt }
            val history = ownedVersions.filter { it.status != "pending" }.sortedByDescending { it.respondedAt ?: 0 }

            // My uploads on tools I collaborate on.
            val collaborating = collab?.collaborating ?: emptyList()
            val uploads = runCatching {
                collaborating.map { t -> async { t.id to (runCatching { toolRepository.versions(t.id) }.getOrNull() ?: emptyList()) } }.awaitAll()
            }.getOrNull()?.toMap() ?: emptyMap()

            _ui.update {
                it.copy(
                    myTools = tools,
                    collabs = collab,
                    pendingVersions = pending,
                    versionHistory = history,
                    myUploadsByTool = uploads,
                    isLoading = false,
                )
            }
        }
    }

    fun accept(r: IncomingCollabRequest) = act { toolRepository.acceptCollaboration(r.toolId, r.requestId) }
    fun reject(r: IncomingCollabRequest) = act { toolRepository.rejectCollaboration(r.toolId, r.requestId) }
    fun approve(v: ToolVersion) = act { toolRepository.approveVersion(v.toolId, v.id) }
    fun rejectVersion(v: ToolVersion) = act { toolRepository.rejectVersion(v.toolId, v.id) }

    private fun act(block: suspend () -> Unit) {
        viewModelScope.launch {
            runCatching { block() }
            load(force = true)
        }
    }
}

@HiltViewModel
class UploadVersionViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
) : ViewModel() {
    fun submit(
        toolId: String,
        version: String,
        notes: String?,
        fileUrl: String?,
        onSuccess: () -> Unit,
        onError: () -> Unit,
    ) {
        viewModelScope.launch {
            runCatching { toolRepository.uploadVersion(toolId, version, notes, fileUrl) }
                .onSuccess { onSuccess() }
                .onFailure { onError() }
        }
    }
}
