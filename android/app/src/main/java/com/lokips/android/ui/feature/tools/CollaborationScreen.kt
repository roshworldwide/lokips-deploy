package com.lokips.android.ui.feature.tools

import com.lokips.android.ui.components.iconClickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CallMerge
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.ToolCollaborator
import com.lokips.android.data.model.ToolVersion
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Collaboration project-management page — port of the web `CollaborationSection`.
 * Header ("Back to Project" · Collaboration · Project: {name} · owner-only Invite
 * Collaborator), a Main Library card (Version/Files/Last Updated/Owner + Download
 * and owner Update Main Library), and a "Collaborators (N)" list where each item
 * shows the collaborator + a Working-Library sub-card with status/visibility
 * badges, stats, and role-gated actions.
 *
 * The web page is a mock/preview: the "library files" concept is not backed by
 * the tools API, so each collaborator's working library is derived from their
 * latest version submission (status pending→Ready for Review, approved→Published)
 * and library/main-library management actions surface a "coming soon" toast to
 * mirror the web's non-functional buttons. See backendGaps for the missing fields.
 */
@Composable
fun CollaborationScreen(
    toolId: String,
    onBack: () -> Unit,
    vm: CollaborationViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    LaunchedEffect(toolId) { vm.load(toolId) }
    val ui by vm.ui.collectAsStateWithLifecycle()
    CollaborationContent(
        ui = ui,
        onBack = onBack,
        onComingSoon = { toast.show("Library management is coming soon") },
        onInvite = { username, message ->
            vm.inviteCollaborator(username, message) { toast.show(it) }
        },
    )
}

/**
 * STATELESS collaboration-management body — all data arrives via [ui] and the
 * single [onComingSoon] side-effect, so the screenshot test renders it directly.
 */
@Composable
internal fun CollaborationContent(
    ui: CollaborationViewModel.UiState,
    onBack: () -> Unit,
    onComingSoon: () -> Unit,
    /** Owner-only invite. Defaulted so the screenshot test renders unchanged. */
    onInvite: (username: String, message: String?) -> Unit = { _, _ -> },
) {
    var showInvite by remember { mutableStateOf(false) }
    val colors = LokipsTheme.colors
    val comingSoon = onComingSoon

    Column(Modifier.fillMaxSize().background(colors.background)) {
        // Header
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.clickable { onBack() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = colors.muted, modifier = Modifier.size(16.dp))
                Text("Back to Project", style = LokipsType.sans(13), color = colors.muted)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Filled.Group, null, tint = colors.ink, modifier = Modifier.size(24.dp))
                Text("Collaboration", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
            }
            ui.tool?.let { tool ->
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Project: ", style = LokipsType.sans(14), color = colors.muted)
                    Text(tool.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                }
                if (ui.isOwner) {
                    OutlineActionButton("Invite Collaborator", Icons.Filled.Group) { showInvite = true }
                }
            }
        }
        HorizontalDivider(color = colors.border)

        val tool = ui.tool
        when {
            tool != null -> Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                MainLibraryCard(tool, ui.mainVersion, ui.isOwner, onComingSoon = comingSoon)

                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Filled.Group, null, tint = colors.ink, modifier = Modifier.size(20.dp))
                        Text("Collaborators (${ui.collaborators.size})", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
                    }
                    if (ui.collaborators.isEmpty()) {
                        Text(
                            "No collaborators have joined this project yet.",
                            style = LokipsType.sans(14), color = colors.muted,
                        )
                    } else {
                        ui.collaborators.forEach { c ->
                            CollaboratorCard(
                                collaborator = c,
                                latestVersion = ui.versionsByUser[c.userId]?.firstOrNull(),
                                isOwner = ui.isOwner,
                                isMe = c.userId == ui.currentUserId,
                                onComingSoon = comingSoon,
                            )
                        }
                    }
                }
            }

            ui.isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }

            else -> EmptyStateView(
                icon = Icons.Filled.Group,
                title = "Couldn't load project",
                message = "This project may have been removed.",
            )
        }
    }

    if (showInvite) {
        InviteCollaboratorDialog(
            onDismiss = { showInvite = false },
            onSend = { username, message ->
                showInvite = false
                onInvite(username, message)
            },
        )
    }
}

/**
 * Owner-side invite, backed by `POST /tools/:id/collaborate/invite`. The button
 * behind this used to raise a "coming soon" toast — the mirror of a
 * collaborator's own join request existed server-side but nothing called it.
 */
@Composable
private fun InviteCollaboratorDialog(
    onDismiss: () -> Unit,
    onSend: (username: String, message: String?) -> Unit,
) {
    val colors = LokipsTheme.colors
    var username by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    // The server resolves a handle with or without the "@", so the only thing
    // worth blocking here is an empty one.
    val canSend = username.trim().removePrefix("@").isNotEmpty()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Invite a collaborator", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
        text = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "They'll get a notification and can accept or decline.",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
                LokipsTextField(
                    value = username,
                    onValueChange = { username = it },
                    placeholder = "@username",
                )
                LokipsTextField(
                    value = message,
                    onValueChange = { message = it },
                    placeholder = "Add a message (optional)",
                    singleLine = false,
                )
            }
        },
        confirmButton = {
            TextButton(enabled = canSend, onClick = { onSend(username, message.takeIf { it.isNotBlank() }) }) {
                Text(
                    "Send invite",
                    style = LokipsType.sans(15, FontWeight.SemiBold),
                    color = if (canSend) colors.blue else colors.blueDisabled,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", style = LokipsType.sans(15), color = colors.muted)
            }
        },
        containerColor = colors.background,
    )
}

@Composable
private fun MainLibraryCard(tool: Tool, mainVersion: String, isOwner: Boolean, onComingSoon: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(colors.surface)
            .border(2.dp, colors.blue.copy(alpha = 0.2f), RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    modifier = Modifier.size(44.dp).clip(CircleShape).background(colors.blue.copy(alpha = 0.1f)),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Filled.Star, null, tint = colors.blue, modifier = Modifier.size(22.dp)) }
                Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text("Main Library", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
                    Text("Official project library", style = LokipsType.sans(12), color = colors.muted)
                }
            }
            VisibilityBadge(tool.isPublished)
        }
        StatGrid(
            listOf(
                "Version" to "v$mainVersion",
                "Files" to "—",
                "Last Updated" to RelativeTime.absolute(tool.createdAt),
                "Owner" to (tool.publisherName ?: "Owner"),
            ),
            badges = mapOf("Owner" to (tool.publisherIsVerified to tool.publisherPlan)),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlineActionButton("Download", Icons.Filled.Download, onClick = onComingSoon)
            if (isOwner) {
                OutlineActionButton("Update Main Library", Icons.Filled.Upload, onClick = onComingSoon)
            }
        }
    }
}

@Composable
private fun CollaboratorCard(
    collaborator: ToolCollaborator,
    latestVersion: ToolVersion?,
    isOwner: Boolean,
    isMe: Boolean,
    onComingSoon: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // Map the version submission status onto the web working-library statuses.
    val status = when (latestVersion?.status) {
        "approved" -> "published"
        "pending" -> "ready-for-review"
        else -> "in-progress"
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                UserAvatar(collaborator.userName, collaborator.userAvatar, size = 44.dp)
                Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    NameWithBadges(
                        text = collaborator.userName,
                        isVerified = collaborator.userIsVerified,
                        tier = collaborator.userPlan,
                        style = LokipsType.sans(16, FontWeight.Bold),
                        color = colors.ink,
                    )
                    Text("@${collaborator.userHandle}", style = LokipsType.sans(13), color = colors.muted)
                }
            }
            if (isOwner) {
                Icon(Icons.Filled.MoreVert, "Options", tint = colors.muted, modifier = Modifier.iconClickable { onComingSoon() })
            }
        }

        // Working Library sub-card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.hover)
                .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Filled.Code, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                    Text(
                        latestVersion?.notes?.takeIf { it.isNotEmpty() } ?: "Working Library",
                        style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1,
                    )
                }
                StatusBadgeCollab(status)
            }
            StatGrid(
                listOf(
                    "Version" to "v${latestVersion?.version ?: "1.0"}",
                    "Files" to "—",
                    "Last Updated" to (latestVersion?.let { RelativeTime.absolute(it.createdAt) } ?: "—"),
                ),
            )

            when {
                isOwner && status == "ready-for-review" -> {
                    HorizontalDivider(color = colors.border)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilledActionButton("Merge Changes into Main", Icons.Filled.CallMerge, Modifier.weight(1f), onComingSoon)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlineActionButton("Make This Main Library", Icons.Filled.Star, Modifier.weight(1f), onComingSoon)
                        OutlineActionButton("Publish", Icons.Filled.Visibility, Modifier.weight(1f), onComingSoon)
                    }
                }
                !isOwner && isMe -> {
                    HorizontalDivider(color = colors.border)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilledActionButton("Update Library", Icons.Filled.Upload, Modifier.weight(1f), onComingSoon)
                        OutlineActionButton("Mark Ready for Review", Icons.Filled.CheckCircle, Modifier.weight(1f), onComingSoon)
                    }
                }
                !isOwner && !isMe -> {
                    HorizontalDivider(color = colors.border)
                    Text(
                        "Only visible to owner and collaborator",
                        style = LokipsType.sans(13), color = colors.muted,
                    )
                }
            }
        }
    }
}

@Composable
private fun StatGrid(
    stats: List<Pair<String, String>>,
    /** Stats whose value is a person's name, keyed by label: their seal and plan badge follow it. */
    badges: Map<String, Pair<Boolean, SubscriptionTier>> = emptyMap(),
) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        stats.forEach { (label, value) ->
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(label, style = LokipsType.sans(12), color = colors.muted)
                val badge = badges[label]
                if (badge == null) {
                    Text(value, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                } else {
                    NameWithBadges(value, badge.first, badge.second, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                }
            }
        }
    }
}

@Composable
private fun VisibilityBadge(isPublic: Boolean) {
    val colors = LokipsTheme.colors
    val (label, icon) = if (isPublic) "Public" to Icons.Filled.Visibility else "Private" to Icons.Filled.VisibilityOff
    Row(
        modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.border, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Icon(icon, null, tint = colors.muted, modifier = Modifier.size(11.dp))
        Text(label, style = LokipsType.sans(11, FontWeight.SemiBold), color = colors.muted)
    }
}

@Composable
private fun StatusBadgeCollab(status: String) {
    val colors = LokipsTheme.colors
    val (label, color) = when (status) {
        "ready-for-review" -> "Ready for Review" to colors.blue
        "published" -> "Published" to colors.success
        else -> "In Progress" to colors.muted
    }
    Text(
        label,
        style = LokipsType.sans(11, FontWeight.SemiBold), color = color,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
private fun OutlineActionButton(text: String, icon: ImageVector, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = modifier
            .heightIn(min = 42.dp)
            .clip(RoundedCornerShape(50))
            .border(1.dp, colors.border, RoundedCornerShape(50))
            .clickable { onClick() }
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, null, tint = colors.ink, modifier = Modifier.size(15.dp))
        Spacer(Modifier.size(6.dp))
        Text(text, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
    }
}

@Composable
private fun FilledActionButton(text: String, icon: ImageVector, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = modifier
            .heightIn(min = 42.dp)
            .clip(RoundedCornerShape(50))
            .background(colors.blue)
            .clickable { onClick() }
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, null, tint = Color.White, modifier = Modifier.size(15.dp))
        Spacer(Modifier.size(6.dp))
        Text(text, style = LokipsType.sans(13, FontWeight.SemiBold), color = Color.White, maxLines = 1)
    }
}

@HiltViewModel
class CollaborationViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private var toolId: String = ""

    /**
     * Owner-only invite. [onToast] carries the server's own wording on a
     * rejection — "user not found" and "already invited" are different
     * problems with different fixes, and only the server can tell them apart.
     */
    fun inviteCollaborator(username: String, message: String?, onToast: (String) -> Unit) {
        val handle = username.trim().removePrefix("@")
        if (handle.isEmpty()) return
        viewModelScope.launch {
            runCatching { toolRepository.inviteCollaborator(toolId, handle, message) }
                .onSuccess { onToast("Invite sent to @$handle") }
                .onFailure { onToast(it.userMessage("Couldn't send that invite.")) }
        }
    }

    data class UiState(
        val tool: Tool? = null,
        val collaborators: List<ToolCollaborator> = emptyList(),
        // Each collaborator's version submissions (most-recent first) → working library.
        val versionsByUser: Map<String, List<ToolVersion>> = emptyMap(),
        val mainVersion: String = "1.0",
        val isOwner: Boolean = false,
        val currentUserId: String = "",
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var loaded = false

    fun load(toolId: String) {
        // Recorded even on a repeat call, so the invite action always has an id.
        this.toolId = toolId
        if (loaded) return
        loaded = true
        val me = sessionManager.user?.id ?: ""
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true, currentUserId = me) }
            val toolDeferred = async { runCatching { toolRepository.fetch(toolId) }.getOrNull() }
            val collabsDeferred = async { runCatching { toolRepository.myCollaborations() }.getOrNull() }
            val versionsDeferred = async { runCatching { toolRepository.versions(toolId) }.getOrNull() ?: emptyList() }

            val tool = toolDeferred.await()
            val collaborators = collabsDeferred.await()?.collaboratorsByTool?.get(toolId).orEmpty()
            val versions = versionsDeferred.await().sortedByDescending { it.createdAt }
            val byUser = versions.groupBy { it.uploaderId }
            // Newest approved version drives the "main library" version number.
            val mainVersion = versions.firstOrNull { it.status == "approved" }?.version ?: "1.0"

            _ui.update {
                it.copy(
                    tool = tool,
                    collaborators = collaborators,
                    versionsByUser = byUser,
                    mainVersion = mainVersion,
                    isOwner = tool != null && tool.ownerId == me,
                    isLoading = false,
                )
            }
        }
    }
}
