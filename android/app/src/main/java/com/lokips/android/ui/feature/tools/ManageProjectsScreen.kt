package com.lokips.android.ui.feature.tools

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Cached
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.PersonRemove
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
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
import com.lokips.android.data.model.ToolCollaborator
import com.lokips.android.data.model.ToolVersion
import com.lokips.android.data.model.UpdateToolPayload
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.NameWithBadges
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
 * Manage Projects — owner dashboard for tools + collaboration, port of the web
 * `ManageProjects` page. Five tabs mirroring web: Web Network (live) · Offline ·
 * Requests · Updates · My Collabs — each with a live count. Live/Offline tool
 * cards carry Edit / View / Make Private‑or‑Publish / Delete actions plus a
 * Collaborators section (per‑collaborator Remove). Pushed screen → back arrow.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ManageProjectsScreen(
    onBack: () -> Unit,
    onOpenTool: (String) -> Unit,
    onPublish: () -> Unit,
    onEditTool: (String) -> Unit = {},
    onExplore: () -> Unit = {},
    onOpenCollaboration: (String) -> Unit = {},
    vm: ManageProjectsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    LaunchedEffect(Unit) { vm.load() }
    val ui by vm.ui.collectAsStateWithLifecycle()
    var uploadFor by remember { mutableStateOf<Tool?>(null) }
    var deleteTarget by remember { mutableStateOf<Tool?>(null) }
    // Publish/make‑offline confirm dialog: the tool + intended new "live" state.
    var moveTarget by remember { mutableStateOf<Pair<Tool, Boolean>?>(null) }

    ManageProjectsContent(
        ui = ui,
        onBack = onBack,
        onPublish = onPublish,
        onOpenTool = onOpenTool,
        onEditTool = onEditTool,
        onExplore = onExplore,
        onOpenCollaboration = onOpenCollaboration,
        onSelectTab = vm::selectTab,
        onMove = { tool, toLive -> moveTarget = tool to toLive },
        onDelete = { deleteTarget = it },
        onRemoveCollaborator = { toolId, c ->
            vm.removeCollaborator(toolId, c.requestId) { toast.show("Collaborator removed") }
        },
        onAccept = { req -> vm.accept(req) { toast.show("Accepted collaboration from ${req.requester.name}") } },
        onReject = { req -> vm.reject(req) { toast.show("Declined request from ${req.requester.name}") } },
        onApproveVersion = { v -> vm.approve(v) { toast.show("Update approved") } },
        onRejectVersion = { v -> vm.rejectVersion(v) { toast.show("Update rejected") } },
        onUpload = { uploadFor = it },
    )

    uploadFor?.let { tool ->
        UploadVersionSheet(
            tool = tool,
            onDismiss = { uploadFor = null },
            onUploaded = { uploadFor = null; vm.load(force = true) },
        )
    }

    deleteTarget?.let { tool ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text("Delete Project?", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink) },
            text = {
                Text(
                    "Are you sure you want to delete \"${tool.name}\"? This action cannot be undone.",
                    style = LokipsType.sans(14), color = colors.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    deleteTarget = null
                    vm.deleteTool(tool) { toast.show("Project deleted") }
                }) { Text("Delete", color = colors.error, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { deleteTarget = null }) { Text("Cancel", color = colors.ink) }
            },
            containerColor = colors.background,
        )
    }

    moveTarget?.let { (tool, toLive) ->
        AlertDialog(
            onDismissRequest = { moveTarget = null },
            title = {
                Text(
                    if (toLive) "Make Project Live?" else "Make Project Offline?",
                    style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink,
                )
            },
            text = {
                Text(
                    if (toLive) {
                        "This will make \"${tool.name}\" visible to all users on Web Network. " +
                            "Make sure you've added all required information (keywords, pricing, contact info)."
                    } else {
                        "This will hide \"${tool.name}\" from Web Network. " +
                            "Only your followers will be able to see it on your profile."
                    },
                    style = LokipsType.sans(14), color = colors.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    moveTarget = null
                    vm.moveTool(tool, toLive) { toast.show(if (toLive) "Project is now live" else "Project made offline") }
                }) { Text("Confirm", color = colors.blue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { moveTarget = null }) { Text("Cancel", color = colors.ink) }
            },
            containerColor = colors.background,
        )
    }
}

/**
 * STATELESS Manage-Projects body — top bar, tab strip and the tabbed list.
 * Confirmation dialogs + the upload sheet stay in the screen (driven by its own
 * state); this raises [onMove]/[onDelete]/[onUpload] etc. as callbacks, so the
 * screenshot test renders it directly with a mock [ManageProjectsViewModel.UiState].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ManageProjectsContent(
    ui: ManageProjectsViewModel.UiState,
    onBack: () -> Unit = {},
    onPublish: () -> Unit = {},
    onOpenTool: (String) -> Unit = {},
    onEditTool: (String) -> Unit = {},
    onExplore: () -> Unit = {},
    onOpenCollaboration: (String) -> Unit = {},
    onSelectTab: (ManageTab) -> Unit = {},
    onMove: (Tool, Boolean) -> Unit = { _, _ -> },
    onDelete: (Tool) -> Unit = {},
    onRemoveCollaborator: (String, ToolCollaborator) -> Unit = { _, _ -> },
    onAccept: (IncomingCollabRequest) -> Unit = {},
    onReject: (IncomingCollabRequest) -> Unit = {},
    onApproveVersion: (ToolVersion) -> Unit = {},
    onRejectVersion: (ToolVersion) -> Unit = {},
    onUpload: (Tool) -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val collaboratorsByTool = ui.collabs?.collaboratorsByTool ?: emptyMap()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Manage Projects", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                // Web renders a labelled "New Project" button; mirror the wording.
                Row(
                    modifier = Modifier.clickable { onPublish() }.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(Icons.Filled.Add, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                    Text("New Project", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.blue)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        val live = ui.myTools.filter { it.isPublished }
        val offline = ui.myTools.filter { !it.isPublished }
        SegmentedTabs(
            selected = ui.tab,
            liveCount = live.size,
            offlineCount = offline.size,
            requestCount = ui.collabs?.incoming?.size ?: 0,
            versionCount = ui.pendingVersions.size,
            collabCount = ui.collabs?.collaborating?.size ?: 0,
            onSelect = onSelectTab,
        )
        HorizontalDivider(color = colors.border)

        if (ui.isLoading && ui.myTools.isEmpty() && ui.collabs == null) {
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }
        } else {
            LazyColumn(Modifier.fillMaxSize()) {
                when (ui.tab) {
                    ManageTab.LIVE -> ownedToolsTab(
                        tools = live, live = true, collaboratorsByTool = collaboratorsByTool,
                        onOpenTool = onOpenTool, onEditTool = onEditTool, onPublish = onPublish,
                        onMove = { onMove(it, false) }, onDelete = { onDelete(it) },
                        onRemoveCollaborator = onRemoveCollaborator,
                        onOpenCollaboration = onOpenCollaboration,
                    )
                    ManageTab.OFFLINE -> ownedToolsTab(
                        tools = offline, live = false, collaboratorsByTool = collaboratorsByTool,
                        onOpenTool = onOpenTool, onEditTool = onEditTool, onPublish = onPublish,
                        onMove = { onMove(it, true) }, onDelete = { onDelete(it) },
                        onRemoveCollaborator = onRemoveCollaborator,
                        onOpenCollaboration = onOpenCollaboration,
                    )
                    ManageTab.REQUESTS -> requestsTab(ui.collabs?.incoming ?: emptyList(), onOpenTool, onAccept, onReject)
                    ManageTab.VERSIONS -> versionsTab(ui.pendingVersions, ui.versionHistory, onApproveVersion, onRejectVersion)
                    ManageTab.COLLAB -> collabTab(ui.collabs?.collaborating ?: emptyList(), ui.myUploadsByTool, onOpenTool, onExplore, onUpload = onUpload)
                }
            }
        }
    }
}

// MARK: - Tabs (LazyListScope extensions)

private fun androidx.compose.foundation.lazy.LazyListScope.ownedToolsTab(
    tools: List<Tool>,
    live: Boolean,
    collaboratorsByTool: Map<String, List<ToolCollaborator>>,
    onOpenTool: (String) -> Unit,
    onEditTool: (String) -> Unit,
    onPublish: () -> Unit,
    onMove: (Tool) -> Unit,
    onDelete: (Tool) -> Unit,
    onRemoveCollaborator: (String, ToolCollaborator) -> Unit,
    onOpenCollaboration: (String) -> Unit,
) {
    if (tools.isEmpty()) {
        item {
            EmptyStateView(
                icon = if (live) Icons.Filled.Public else Icons.Filled.VisibilityOff,
                title = if (live) "No Live Projects" else "No Offline Projects",
                message = if (live) {
                    "You haven't published any projects to Web Network yet"
                } else {
                    "You haven't saved any projects to your profile yet"
                },
                actionLabel = if (live) "Publish Your First Project" else "Create Private Project",
                onAction = onPublish,
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        items(tools, key = { it.id }) { tool ->
            OwnedToolCard(
                tool = tool,
                live = live,
                collaborators = collaboratorsByTool[tool.id].orEmpty(),
                onOpenTool = { onOpenTool(tool.id) },
                onEdit = { onEditTool(tool.id) },
                onMove = { onMove(tool) },
                onDelete = { onDelete(tool) },
                onRemoveCollaborator = { c -> onRemoveCollaborator(tool.id, c) },
                onOpenCollaboration = { onOpenCollaboration(tool.id) },
            )
            HorizontalDivider(color = LokipsTheme.colors.border)
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.requestsTab(
    reqs: List<IncomingCollabRequest>,
    onOpenTool: (String) -> Unit,
    onAccept: (IncomingCollabRequest) -> Unit,
    onReject: (IncomingCollabRequest) -> Unit,
) {
    if (reqs.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Outlined.MailOutline,
                title = "No Pending Requests",
                message = "You don't have any collaboration requests at the moment",
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        items(reqs, key = { it.requestId }) { req ->
            RequestRow(
                req,
                onOpenProject = { onOpenTool(req.toolId) },
                onAccept = { onAccept(req) },
                onReject = { onReject(req) },
            )
            HorizontalDivider(color = LokipsTheme.colors.border)
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.versionsTab(
    pending: List<ToolVersion>,
    history: List<ToolVersion>,
    onApprove: (ToolVersion) -> Unit,
    onRejectVersion: (ToolVersion) -> Unit,
) {
    if (pending.isEmpty() && history.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Filled.Cached,
                title = "No Pending Updates",
                message = "You don't have any version updates waiting for approval",
                modifier = Modifier.padding(top = 50.dp),
            )
        }
    } else {
        if (pending.isNotEmpty()) {
            item { SectionHeader("Pending review") }
            items(pending, key = { it.id }) { v ->
                VersionRow(
                    v, showActions = true,
                    onApprove = { onApprove(v) },
                    onReject = { onRejectVersion(v) },
                )
                HorizontalDivider(color = LokipsTheme.colors.border)
            }
        }
        if (history.isNotEmpty()) {
            item { SectionHeader("Version History") }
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
    onExplore: () -> Unit,
    onUpload: (Tool) -> Unit,
) {
    if (tools.isEmpty()) {
        item {
            EmptyStateView(
                icon = Icons.Filled.Group,
                title = "No Collaboration Tasks",
                message = "You haven't been accepted as a collaborator on any project yet.",
                actionLabel = "Explore Projects",
                onAction = onExplore,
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
    liveCount: Int,
    offlineCount: Int,
    requestCount: Int,
    versionCount: Int,
    collabCount: Int,
    onSelect: (ManageTab) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ManageTab.entries.forEach { tab ->
            val isSel = selected == tab
            val count = when (tab) {
                ManageTab.LIVE -> liveCount
                ManageTab.OFFLINE -> offlineCount
                ManageTab.REQUESTS -> requestCount
                ManageTab.VERSIONS -> versionCount
                ManageTab.COLLAB -> collabCount
            }
            Text(
                text = "${tab.label} ($count)",
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (isSel) Color.White else colors.ink,
                maxLines = 1,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (isSel) colors.blue else colors.hover)
                    .clickable { onSelect(tab) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

/**
 * A tool the viewer owns — name + status badge, description, likes/comments,
 * Edit/View/Make‑Private‑or‑Publish/Delete actions, and a Collaborators section
 * (web ManageProjects live/offline cards).
 */
@Composable
private fun OwnedToolCard(
    tool: Tool,
    live: Boolean,
    collaborators: List<ToolCollaborator>,
    onOpenTool: () -> Unit,
    onEdit: () -> Unit,
    onMove: () -> Unit,
    onDelete: () -> Unit,
    onRemoveCollaborator: (ToolCollaborator) -> Unit,
    onOpenCollaboration: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(tool.name, style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink, maxLines = 1)
            Badge(if (live) "Live" else "Private", if (live) colors.success else colors.muted)
        }
        if (tool.description.isNotEmpty()) {
            Text(tool.description, style = LokipsType.sans(13), color = colors.muted, maxLines = 2)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            tool.category?.takeIf { it.isNotEmpty() }?.let {
                Text(
                    it, style = LokipsType.sans(11, FontWeight.SemiBold), color = colors.muted,
                    modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.border, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp),
                )
            }
            Text("${tool.likes} likes • ${tool.comments} comments", style = LokipsType.sans(12), color = colors.muted)
        }

        // Action buttons — Edit / View / Make Private‑or‑Publish / Delete.
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            CardActionButton("Edit", Icons.Filled.Edit, onEdit, Modifier.weight(1f))
            CardActionButton("View", Icons.Filled.Visibility, onOpenTool, Modifier.weight(1f))
            if (live) {
                CardActionButton("Make Private", Icons.Filled.VisibilityOff, onMove, Modifier.weight(1f))
            } else {
                CardActionButton("Publish", Icons.Filled.Public, onMove, Modifier.weight(1f))
            }
            IconActionButton(Icons.Filled.Delete, "Delete", onDelete, tint = colors.error)
        }

        // Collaborators section.
        if (collaborators.isNotEmpty()) {
            HorizontalDivider(color = colors.border)
            Row(
                modifier = Modifier.clickable { onOpenCollaboration() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Filled.Group, null, tint = colors.ink, modifier = Modifier.size(16.dp))
                Text("Collaborators (${collaborators.size})", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
            }
            collaborators.forEach { c ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.hover)
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    UserAvatar(c.userName, c.userAvatar, size = 32.dp)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        NameWithBadges(
                            text = c.userName,
                            isVerified = c.userIsVerified,
                            tier = c.userPlan,
                            style = LokipsType.sans(14, FontWeight.SemiBold),
                            color = colors.ink,
                        )
                        Text("@${c.userHandle}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                    }
                    Row(
                        modifier = Modifier.clickable { onRemoveCollaborator(c) }.padding(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Filled.PersonRemove, null, tint = colors.error, modifier = Modifier.size(15.dp))
                        Text("Remove", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.error)
                    }
                }
            }
        }
    }
}

@Composable
private fun CardActionButton(text: String, icon: ImageVector, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Row(
        modifier = modifier
            .heightIn(min = 38.dp)
            .clip(RoundedCornerShape(50))
            .border(1.dp, colors.border, RoundedCornerShape(50))
            .clickable { onClick() }
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, null, tint = colors.ink, modifier = Modifier.size(14.dp))
        Spacer(Modifier.size(4.dp))
        Text(text, style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
    }
}

@Composable
private fun IconActionButton(icon: ImageVector, contentDescription: String, onClick: () -> Unit, tint: Color) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(50))
            .border(1.dp, colors.border, RoundedCornerShape(50))
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription, tint = tint, modifier = Modifier.size(16.dp)) }
}

@Composable
private fun RequestRow(req: IncomingCollabRequest, onOpenProject: () -> Unit, onAccept: () -> Unit, onReject: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UserAvatar(req.requester.name, req.requester.avatar, size = 36.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    NameWithBadges(
                        text = req.requester.name,
                        isVerified = req.requester.isVerified,
                        tier = req.requester.plan,
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = colors.ink,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    // Request date badge.
                    Row(
                        modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.border, RoundedCornerShape(50)).padding(horizontal = 7.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Icon(Icons.Outlined.Schedule, null, tint = colors.muted, modifier = Modifier.size(11.dp))
                        Text(RelativeTime.absolute(req.createdAt), style = LokipsType.sans(10, FontWeight.SemiBold), color = colors.muted)
                    }
                }
                Text(
                    req.message?.takeIf { it.isNotEmpty() } ?: "Wants to collaborate on \"${req.toolName}\"",
                    style = LokipsType.sans(13), color = colors.muted,
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Project:", style = LokipsType.sans(13), color = colors.muted)
                    Text(
                        req.toolName,
                        style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.blue,
                        modifier = Modifier.clickable { onOpenProject() },
                    )
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            LokipsPillButton("Accept", onAccept, kind = PillKind.FILLED, height = 40.dp, modifier = Modifier.weight(1f))
            LokipsPillButton("Reject", onReject, kind = PillKind.OUTLINE, height = 40.dp, modifier = Modifier.weight(1f))
        }
    }
}

/** Last path segment of an upload URL, percent-decoded — mirrors the web. */
private fun fileNameFromUrl(url: String): String = runCatching {
    java.net.URLDecoder.decode(url.substringAfterLast('/'), "UTF-8").ifBlank { "attachment" }
}.getOrDefault("attachment")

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
                Row(verticalAlignment = Alignment.CenterVertically) {
                    NameWithBadges(
                        text = v.uploaderName ?: "Someone",
                        isVerified = v.uploaderIsVerified,
                        tier = v.uploaderPlan,
                        style = LokipsType.sans(14, FontWeight.SemiBold),
                        color = colors.ink,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Text(" · v${v.version}", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                }
                Text(RelativeTime.short(v.createdAt), style = LokipsType.sans(12), color = colors.muted)
            }
            if (!showActions) StatusBadge(v.status)
        }
        if (!v.notes.isNullOrEmpty()) {
            Text(v.notes!!, style = LokipsType.sans(13), color = colors.muted)
        }
        // You cannot judge an update you cannot open. The submitted file was
        // shown as a bare name with nothing behind it, so the owner had to
        // approve blind (client 2026-08-10). Tapping opens it in the browser,
        // which previews images/PDFs/text and downloads anything else.
        val fileUrl = v.fileUrl
        if (!fileUrl.isNullOrBlank()) {
            val ctx = androidx.compose.ui.platform.LocalContext.current
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.surface)
                    .clickable {
                        runCatching {
                            ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(fileUrl)))
                        }
                    }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Filled.Description, contentDescription = null, tint = colors.blue, modifier = Modifier.size(18.dp))
                Text(
                    fileNameFromUrl(fileUrl),
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = colors.blue,
                    maxLines = 1,
                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text("View", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.blue)
            }
        } else {
            Text("No file was attached to this submission.", style = LokipsType.sans(12), color = colors.muted)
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
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(tool.name, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                if (tool.description.isNotEmpty()) {
                    Text(tool.description, style = LokipsType.sans(13), color = colors.muted, maxLines = 2)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    tool.category?.takeIf { it.isNotEmpty() }?.let {
                        Text(
                            it, style = LokipsType.sans(11, FontWeight.SemiBold), color = colors.muted,
                            modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.border, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                    Badge("Collaborator", colors.blue)
                }
            }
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
    LIVE("Web Network"),
    OFFLINE("Offline"),
    REQUESTS("Requests"),
    VERSIONS("Updates"),
    COLLAB("My Collabs"),
}

@HiltViewModel
class ManageProjectsViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val tab: ManageTab = ManageTab.LIVE,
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

    fun accept(r: IncomingCollabRequest, onDone: () -> Unit) = act(onDone) { toolRepository.acceptCollaboration(r.toolId, r.requestId) }
    fun reject(r: IncomingCollabRequest, onDone: () -> Unit) = act(onDone) { toolRepository.rejectCollaboration(r.toolId, r.requestId) }
    fun approve(v: ToolVersion, onDone: () -> Unit) = act(onDone) { toolRepository.approveVersion(v.toolId, v.id) }
    fun rejectVersion(v: ToolVersion, onDone: () -> Unit) = act(onDone) { toolRepository.rejectVersion(v.toolId, v.id) }
    fun deleteTool(tool: Tool, onDone: () -> Unit) = act(onDone) { toolRepository.delete(tool.id) }
    fun moveTool(tool: Tool, toLive: Boolean, onDone: () -> Unit) =
        act(onDone) { toolRepository.update(tool.id, UpdateToolPayload(isPublished = toLive)) }
    fun removeCollaborator(toolId: String, requestId: String, onDone: () -> Unit) =
        act(onDone) { toolRepository.rejectCollaboration(toolId, requestId) }

    private fun act(onDone: () -> Unit = {}, block: suspend () -> Unit) {
        viewModelScope.launch {
            val ok = runCatching { block() }.isSuccess
            load(force = true)
            if (ok) onDone()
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
