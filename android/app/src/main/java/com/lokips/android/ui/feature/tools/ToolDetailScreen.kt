package com.lokips.android.ui.feature.tools

import com.lokips.android.ui.components.iconClickable
import com.lokips.android.ui.components.LokipsIcons
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.automirrored.filled.TrendingUp
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.ToolCollaborator
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.ToolComment
import com.lokips.android.data.model.UserStub
import com.lokips.android.data.model.ToolVersion
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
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

/** Web ToolDetail tabs — Overview · Libraries · Comments · Collaborators. */
enum class ToolDetailTab(val label: String) {
    OVERVIEW("Overview"),
    LIBRARIES("Libraries"),
    COMMENTS("Comments"),
    COLLABORATORS("Collaborators"),
}

/**
 * Tool detail — port of iOS `ToolDetailView`. VM-bound shell that collects state
 * and delegates to the stateless [ToolDetailContent] (which the screenshot test
 * renders directly with mock data).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ToolDetailScreen(
    idOrSlug: String,
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onExploreMore: () -> Unit = {},
    onOpenTool: (String) -> Unit = {},
    vm: ToolDetailViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val toast = LocalToastController.current
    LaunchedEffect(idOrSlug) { vm.load(idOrSlug) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    var selectedTab by remember { mutableStateOf(ToolDetailTab.OVERVIEW) }
    var newComment by remember { mutableStateOf("") }
    var showMenu by remember { mutableStateOf(false) }
    var showCollab by remember { mutableStateOf(false) }
    var showReport by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Text(
                    ui.tool?.name ?: "Tool",
                    style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink,
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                Box {
                    IconButton(onClick = { showMenu = true }) {
                        Icon(Icons.Filled.MoreVert, "More", tint = colors.ink)
                    }
                    DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                        if (!ui.isOwner) {
                            DropdownMenuItem(
                                leadingIcon = { Icon(Icons.Outlined.Flag, null, tint = colors.error) },
                                text = { Text("Report tool", color = colors.error) },
                                onClick = { showMenu = false; showReport = true },
                            )
                        }
                        if (ui.isOwner) {
                            DropdownMenuItem(
                                leadingIcon = { Icon(Icons.Filled.Delete, null, tint = colors.error) },
                                text = { Text("Delete tool", color = colors.error) },
                                onClick = { showMenu = false; vm.deleteTool { toast.show("Tool deleted"); onBack() } },
                            )
                        }
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        val tool = ui.tool
        when {
            tool != null -> ToolDetailContent(
                tool = tool,
                comments = ui.comments,
                collaborators = ui.collaborators,
                publicCollaborators = ui.publicCollaborators,
                versions = ui.versions,
                relatedTools = ui.relatedTools,
                publisherToolCount = ui.publisherToolCount,
                collaborationStatus = ui.collaborationStatus,
                selectedTab = selectedTab,
                isOwner = ui.isOwner,
                newComment = newComment,
                isPostingComment = ui.isPostingComment,
                onSelectTab = { selectedTab = it },
                onToggleLike = { vm.toggleLike() },
                onToggleSave = { vm.toggleSave() },
                onOpenRelated = onOpenTool,
                onExploreMore = onExploreMore,
                onTryNow = {
                    websiteUrl(tool)?.let {
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(it)))
                        }
                    }
                },
                onShare = {
                    // Fixed template + Lokips tool page link (client spec 2026-08-14).
                    ShareLinks.send(context, ShareLinks.toolMessage(tool.name, tool.tagline, tool.id))
                },
                onOpenPublisher = { tool.publisherHandle?.let(onOpenProfile) },
                onSendMessage = { toast.show("Messaging the publisher is on the web for now") },
                onCollaborate = { showCollab = true },
                onCommentChange = { newComment = it },
                onPostComment = {
                    vm.postComment(newComment) { newComment = "" }
                },
                pendingCommentIds = ui.pendingCommentIds,
                commentError = ui.commentError,
                onDismissCommentError = { vm.clearCommentError() },
            )

            ui.isLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

            else -> EmptyStateView(
                icon = Icons.Filled.Settings,
                title = "Couldn't load tool",
                message = ui.error,
            )
        }
    }

    val detailTool = ui.tool
    if (showCollab && detailTool != null) {
        CollaborationRequestScreen(
            tool = detailTool,
            onDismiss = { showCollab = false },
            onSent = {
                showCollab = false
                vm.markRequestSent()
                toast.show("Collaboration request sent")
            },
        )
    }
    if (showReport && detailTool != null) {
        ReportToolSheet(
            onDismiss = { showReport = false },
            onSubmit = { reason -> vm.report(reason) { showReport = false; toast.show("Report submitted") } },
        )
    }
}

/**
 * STATELESS tool-detail body — every datum and event arrives as a param so the
 * screenshot test can render it directly. No VM / repo access.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ToolDetailContent(
    tool: Tool,
    comments: List<ToolComment>,
    collaborators: List<ToolCollaborator>,
    /** Accepted collaborators (public endpoint) shown in the Collaborators tab. */
    publicCollaborators: List<com.lokips.android.data.model.ToolCollaboratorPublic> = emptyList(),
    versions: List<ToolVersion>,
    selectedTab: ToolDetailTab,
    isOwner: Boolean,
    newComment: String,
    isPostingComment: Boolean,
    onSelectTab: (ToolDetailTab) -> Unit,
    onToggleLike: () -> Unit,
    onToggleSave: () -> Unit,
    onTryNow: () -> Unit,
    onShare: () -> Unit,
    onOpenPublisher: () -> Unit,
    onSendMessage: () -> Unit,
    onCollaborate: () -> Unit,
    onCommentChange: (String) -> Unit,
    onPostComment: () -> Unit,
    relatedTools: List<Tool> = emptyList(),
    publisherToolCount: Int = 0,
    collaborationStatus: String = "none",
    onOpenRelated: (String) -> Unit = {},
    onExploreMore: () -> Unit = {},
    /** Optimistic comments still in flight — rendered with a "Posting…" stamp. */
    pendingCommentIds: Set<String> = emptySet(),
    /** Client-facing copy for a comment the server rejected. */
    commentError: String? = null,
    onDismissCommentError: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        HeaderSection(tool)
        StatsRow(tool, onShare, Modifier.padding(horizontal = 16.dp))
        TagsRow(tool)
        ActionSection(tool, isOwner, onTryNow, onToggleLike, onToggleSave, onCollaborate)
        PricingCard(tool, onPurchase = onTryNow)
        PublisherCard(tool, isOwner, publisherToolCount, onOpenPublisher, onSendMessage)
        StatisticsCard(tool)

        HorizontalDivider(color = colors.border)
        ToolTabBar(selectedTab, onSelectTab)
        when (selectedTab) {
            ToolDetailTab.OVERVIEW -> OverviewTab(tool)
            ToolDetailTab.COMMENTS -> CommentsSection(
                comments = comments,
                newComment = newComment,
                isPosting = isPostingComment,
                onCommentChange = onCommentChange,
                onPost = onPostComment,
                pendingIds = pendingCommentIds,
                commentError = commentError,
                onDismissError = onDismissCommentError,
            )
            ToolDetailTab.LIBRARIES -> LibrariesTab()
            ToolDetailTab.COLLABORATORS -> CollaboratorsTab(tool, isOwner, versions, publicCollaborators, collaborationStatus, onCollaborate)
        }

        if (relatedTools.isNotEmpty()) {
            RelatedToolsSection(relatedTools, onOpenRelated, onExploreMore)
        }
    }
}

/**
 * 'Related Tools & Models' — tools sharing this tool's category (web section).
 *
 * Laid out with FlowRow, NOT LazyVerticalGrid: the parent Column already has a
 * verticalScroll, and nesting a lazy grid inside it crashes on infinite height.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RelatedToolsSection(
    tools: List<Tool>,
    onOpenRelated: (String) -> Unit,
    onExploreMore: () -> Unit,
) {
    val colors = LokipsTheme.colors
    HorizontalDivider(color = colors.border)
    Column(
        modifier = Modifier.padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.AutoMirrored.Filled.TrendingUp, null, tint = colors.blue, modifier = Modifier.size(20.dp))
            Text("Related Tools & Models", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
            Text(
                "${tools.size}",
                style = LokipsType.sans(11, FontWeight.Bold), color = colors.muted,
                modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.hover).padding(horizontal = 7.dp, vertical = 2.dp),
            )
        }
        FlowRow(
            maxItemsInEachRow = 2,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            tools.forEach { rt ->
                Box(Modifier.weight(1f)) {
                    AIToolCard(tool = rt, onOpen = { onOpenRelated(rt.id) })
                }
            }
            // Keep a lone trailing card at half width instead of stretching it.
            if (tools.size % 2 == 1) Spacer(Modifier.weight(1f))
        }
        Box(Modifier.padding(top = 4.dp)) {
            ActionButton("Explore More Tools", Icons.Filled.Layers, filled = false, onClick = onExploreMore)
        }
    }
}

@Composable
private fun ToolTabBar(selected: ToolDetailTab, onSelect: (ToolDetailTab) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 8.dp),
    ) {
        ToolDetailTab.entries.forEach { tab ->
            val isSel = selected == tab
            Column(
                modifier = Modifier.clickable { onSelect(tab) }.padding(horizontal = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    tab.label,
                    style = LokipsType.sans(14, if (isSel) FontWeight.Bold else FontWeight.Normal),
                    color = if (isSel) colors.ink else colors.muted,
                )
                Box(
                    Modifier
                        .heightIn(min = 3.dp, max = 3.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(50))
                        .background(if (isSel) colors.blue else Color.Transparent),
                )
            }
        }
    }
}

@Composable
private fun OverviewTab(tool: Tool) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.padding(horizontal = 16.dp).padding(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Description", style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
        Text(
            tool.description.ifEmpty { tool.tagline },
            style = LokipsType.sans(15), color = colors.ink,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/**
 * Backend tools don't carry code-library metadata (web-only field), so this
 * mirrors the web's empty state rather than inventing libraries.
 */
@Composable
private fun LibrariesTab() {
    TabEmptyState(
        icon = Icons.Filled.Code,
        title = "No code libraries",
        message = "This tool hasn't listed any code libraries or resources yet.",
    )
}

@Composable
private fun CollaboratorsTab(
    tool: Tool,
    isOwner: Boolean,
    versions: List<ToolVersion>,
    /** Accepted collaborators — the same source Manage Projects reads. */
    collaborators: List<com.lokips.android.data.model.ToolCollaboratorPublic>,
    collaborationStatus: String,
    onCollaborate: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // A request that's pending or already accepted can't be sent again.
    val requestSent = collaborationStatus == "pending" || collaborationStatus == "accepted"
    Column(
        modifier = Modifier.padding(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (collaborators.isNotEmpty()) {
            Text(
                "Collaborators (${collaborators.size})",
                style = LokipsType.sans(15, FontWeight.Bold),
                color = colors.ink,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
            collaborators.forEach { c ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    UserAvatar(name = c.name, imageUrl = c.avatar, size = 36.dp)
                    Column(Modifier.weight(1f)) {
                        NameWithBadges(
                            text = c.name,
                            isVerified = c.isVerified,
                            tier = c.plan,
                            style = LokipsType.sans(14, FontWeight.SemiBold),
                            color = colors.ink,
                        )
                        Text("@${c.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                    }
                    Text(
                        "Collaborator",
                        style = LokipsType.sans(11, FontWeight.SemiBold),
                        color = colors.muted,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.hover)
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }

        if (collaborators.isEmpty() && versions.isEmpty()) {
            TabEmptyState(
                icon = Icons.Filled.Group,
                title = "No collaborators yet",
                message = if (isOwner) {
                    "Approved contributors and their version uploads will appear here."
                } else {
                    "Be the first to contribute — request to collaborate on this tool."
                },
            )
            if (!isOwner) {
                Box(Modifier.padding(horizontal = 16.dp)) {
                    ActionButton(
                        if (requestSent) "Collaboration Request Sent" else "Request to Collaborate",
                        Icons.Filled.Group,
                        filled = true,
                        enabled = !requestSent,
                        onClick = onCollaborate,
                    )
                }
            }
        } else {
            versions.forEach { v ->
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    UserAvatar(v.uploaderName ?: "?", v.uploaderAvatar, size = 36.dp)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            NameWithBadges(
                                text = v.uploaderName ?: "Contributor",
                                isVerified = v.uploaderIsVerified,
                                tier = v.uploaderPlan,
                                style = LokipsType.sans(14, FontWeight.SemiBold),
                                color = colors.ink,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            Text("v${v.version}", style = LokipsType.sans(12), color = colors.muted)
                            VersionStatusBadge(v.status)
                        }
                        if (!v.notes.isNullOrEmpty()) {
                            Text(v.notes!!, style = LokipsType.sans(13), color = colors.muted)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun VersionStatusBadge(status: String) {
    val colors = LokipsTheme.colors
    val color = when (status) {
        "approved" -> colors.success
        "rejected" -> colors.error
        else -> Color(0xFFFF7A00)
    }
    Text(
        status.replaceFirstChar { it.uppercase() },
        style = LokipsType.sans(10, FontWeight.SemiBold), color = color,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 6.dp, vertical = 2.dp),
    )
}

@Composable
private fun TabEmptyState(icon: ImageVector, title: String, message: String) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, null, tint = colors.muted, modifier = Modifier.size(34.dp))
        Text(title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
        Text(message, style = LokipsType.sans(14), color = colors.muted, textAlign = TextAlign.Center)
    }
}

/** Banner on the left, title + tagline on the right (web header layout). */
@Composable
private fun HeaderSection(tool: Tool) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Banner(tool)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    tool.name, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink,
                    maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    "TOOL", style = LokipsType.sans(9, FontWeight.Bold), color = colors.muted,
                    modifier = Modifier.clip(RoundedCornerShape(4.dp)).background(colors.hover).padding(horizontal = 5.dp, vertical = 2.dp),
                )
            }
            if (tool.tagline.isNotEmpty()) {
                Text(tool.tagline, fontSize = 14.sp, fontFamily = InterFamily, color = colors.muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun Banner(tool: Tool) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .size(96.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(colors.hover)
            .border(1.dp, colors.border, RoundedCornerShape(14.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Text(tool.name.take(1).uppercase(), style = LokipsType.sans(34, FontWeight.Bold), color = colors.blue)
        if (!tool.image.isNullOrEmpty()) {
            AsyncImage(model = tool.image, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

/** Read-only engagement counts — comments · likes · share. The like/save ACTIONS
 *  live once in [ActionSection]; this row is display-only and carries no save count. */
@Composable
private fun StatsRow(tool: Tool, onShare: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
        Stat(Icons.AutoMirrored.Outlined.Chat, tool.comments, colors.muted)
        // Real, server-counted views (migration 024).
        Stat(Icons.Outlined.Visibility, tool.views, colors.muted)
        Stat(
            if (tool.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
            tool.likes, if (tool.isLiked) colors.like else colors.muted,
        )
        Icon(LokipsIcons.Share, "Share", tint = colors.muted, modifier = Modifier.size(15.dp).iconClickable { onShare() })
    }
}

@Composable
private fun Stat(icon: ImageVector, count: Int, tint: Color, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(15.dp))
        Text(CompactNumber.format(count), style = LokipsType.sans(13), color = colors.muted)
    }
}

/** Category + tags + #hashtags (web's badge row). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TagsRow(tool: Tool) {
    val colors = LokipsTheme.colors
    val tags = tool.tags.filter { it.isNotEmpty() }
    if (!tool.category.isNullOrEmpty() || tags.isNotEmpty()) {
        FlowRow(
            modifier = Modifier.padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            tool.category?.takeIf { it.isNotEmpty() }?.let { cat ->
                Text(
                    cat.replaceFirstChar { it.uppercase() },
                    style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.blue,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.blue.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
            tags.forEach { tag ->
                Text(
                    "#$tag", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.blue,
                    modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.border, RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
        }
    }
}

/** Pricing card — price + a full-width Download/Purchase button (web pricing card). */
@Composable
private fun PricingCard(tool: Tool, onPurchase: () -> Unit) {
    val colors = LokipsTheme.colors
    val isFree = tool.priceInr <= 0
    Card("Pricing") {
        Text(
            if (!isFree) "₹${tool.priceInr}" else "Free",
            style = LokipsType.sans(26, FontWeight.Bold), color = colors.blue,
        )
        if (!tool.websiteUrl.isNullOrEmpty()) {
            ActionButton(
                if (isFree) "Download Now" else "Purchase",
                if (isFree) Icons.Filled.Download else Icons.AutoMirrored.Outlined.OpenInNew,
                filled = true,
                onClick = onPurchase,
            )
        }
    }
}

/**
 * Publisher card — avatar, name, @handle, Tools-Published count, message.
 *
 * The Tools-Published count is fetched from ToolRepository (the publisher's public
 * tool list). BACKEND-GAP: the follower count needs the follows/users service
 * (out of scope for the tools feature), so that column is omitted.
 */
@Composable
private fun PublisherCard(
    tool: Tool,
    isOwner: Boolean,
    publisherToolCount: Int,
    onOpenPublisher: () -> Unit,
    onSendMessage: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Card("Publisher") {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth().clickable { onOpenPublisher() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                UserAvatar(tool.publisherName ?: "?", tool.publisherAvatar, size = 44.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    NameWithBadges(
                        text = tool.publisherName ?: "Unknown",
                        isVerified = tool.publisherIsVerified,
                        tier = tool.publisherPlan,
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = colors.ink,
                    )
                    tool.publisherHandle?.let { Text("@$it", style = LokipsType.sans(13), color = colors.muted) }
                }
            }
            HorizontalDivider(color = colors.border)
            Box(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("$publisherToolCount", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
                    Text("Tools Published", style = LokipsType.sans(11), color = colors.muted)
                }
            }
            if (!isOwner) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 44.dp)
                        .clip(RoundedCornerShape(50))
                        .background(colors.blue)
                        .clickable { onSendMessage() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(Icons.Filled.Chat, null, tint = Color.White, modifier = Modifier.size(14.dp))
                    Spacer(Modifier.size(6.dp))
                    Text("Send Message", style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.White)
                }
            }
        }
    }
}

/** Statistics card — published date, version, category. */
@Composable
private fun StatisticsCard(tool: Tool) {
    Card("Statistics") {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            StatRow("Published", RelativeTime.absolute(tool.createdAt))
            StatRow("Version", "1.0")
            tool.category?.takeIf { it.isNotEmpty() }?.let {
                StatRow("Category", it.replaceFirstChar { c -> c.uppercase() })
            }
        }
    }
}

@Composable
private fun StatRow(label: String, value: String) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = LokipsType.sans(13), color = colors.muted)
        Spacer(Modifier.weight(1f))
        Text(value, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
    }
}

/** Card container with a title — matches the web sidebar cards. */
@Composable
private fun Card(title: String, content: @Composable () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
        content()
    }
}

/** Try Now (website) + Like/Save + Collaborate — uniform 46pt capsule buttons. */
@Composable
private fun ActionSection(
    tool: Tool,
    isOwner: Boolean,
    onTryNow: () -> Unit,
    onToggleLike: () -> Unit,
    onToggleSave: () -> Unit,
    onCollaborate: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (!tool.websiteUrl.isNullOrEmpty()) {
            ActionButton("Try Now", Icons.AutoMirrored.Outlined.OpenInNew, filled = true, onClick = onTryNow)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ActionButton(
                "${tool.likes}",
                if (tool.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                filled = false,
                tint = if (tool.isLiked) colors.like else colors.ink,
                modifier = Modifier.weight(1f),
                onClick = onToggleLike,
            )
            ActionButton(
                if (tool.isSaved) "Saved" else "Save",
                if (tool.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
                filled = false,
                tint = if (tool.isSaved) colors.blue else colors.ink,
                modifier = Modifier.weight(1f),
                onClick = onToggleSave,
            )
        }
    }
}

@Composable
private fun ActionButton(
    text: String,
    icon: ImageVector,
    filled: Boolean,
    modifier: Modifier = Modifier,
    tint: Color = Color.White,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // Disabled: mute both the fill and the label so it reads as "already done".
    val fg = when {
        !enabled -> colors.muted
        filled -> Color.White
        else -> tint
    }
    val bg = when {
        !enabled -> colors.hover
        filled -> colors.blue
        else -> colors.hover
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 46.dp)
            .clip(RoundedCornerShape(50))
            .background(bg)
            .clickable(enabled = enabled) { onClick() },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, null, tint = fg, modifier = Modifier.size(15.dp))
        Spacer(Modifier.size(6.dp))
        Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = fg)
    }
}

@Composable
private fun CommentsSection(
    comments: List<ToolComment>,
    newComment: String,
    isPosting: Boolean,
    onCommentChange: (String) -> Unit,
    onPost: () -> Unit,
    pendingIds: Set<String> = emptySet(),
    commentError: String? = null,
    onDismissError: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    // The send button no longer waits on the network: the comment is already in
    // the list by then, so blocking a second one would be the odd behaviour.
    val canPost = newComment.trim().isNotEmpty()
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("Comments", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.muted)
            Text("${comments.size}", fontSize = 12.sp, fontFamily = InterFamily, color = colors.muted)
        }

        Row(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(14.dp))
                    .background(colors.hover)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                if (newComment.isEmpty()) {
                    Text("Add a comment…", style = LokipsType.sans(14), color = colors.muted)
                }
                BasicTextField(
                    value = newComment,
                    onValueChange = onCommentChange,
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(androidx.compose.foundation.shape.CircleShape)
                    .background(if (canPost) colors.blue else colors.muted.copy(alpha = 0.4f))
                    .clickable(enabled = canPost) { onPost() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, "Post", tint = Color.White, modifier = Modifier.size(16.dp))
            }
        }

        // A rejected comment says so where it was written, in plain words.
        if (commentError != null) {
            Row(
                modifier = Modifier
                    .padding(horizontal = 16.dp)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.error.copy(alpha = 0.1f))
                    .clickable { onDismissError() }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(commentError, style = LokipsType.sans(13), color = colors.error, modifier = Modifier.weight(1f))
                Text("Dismiss", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.error)
            }
        }

        if (comments.isEmpty()) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("No comments yet", style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                Text(
                    "Be the first to tell people what you make of this tool.",
                    style = LokipsType.sans(13),
                    color = colors.muted,
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
            }
        }

        comments.forEach { comment ->
            val pending = comment.id in pendingIds
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                UserAvatar(comment.author.name, comment.author.avatar, size = 32.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        com.lokips.android.ui.components.NameWithBadges(comment.author.name, comment.author.isVerified, comment.author.subscriptionTier, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f, fill = false))
                        Text("@${comment.author.username}", fontSize = 12.sp, fontFamily = InterFamily, color = colors.muted)
                        Text("·", color = colors.muted)
                        Text(
                            // No server timestamp until it lands, and "Posting…"
                            // is the honest label for that moment anyway.
                            if (pending) "Posting…" else RelativeTime.short(comment.createdAt),
                            fontSize = 12.sp, fontFamily = InterFamily, color = colors.muted,
                        )
                    }
                    Text(comment.content, style = LokipsType.sans(14), color = colors.ink)
                }
                if (pending) {
                    CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
                }
            }
        }
    }
}

private fun websiteUrl(tool: Tool): String? {
    val site = tool.websiteUrl?.takeIf { it.isNotEmpty() } ?: return null
    return if (site.startsWith("http")) site else "https://$site"
}

@HiltViewModel
class ToolDetailViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val tool: Tool? = null,
        val comments: List<ToolComment> = emptyList(),
        val collaborators: List<ToolCollaborator> = emptyList(),
        /** Accepted collaborators from GET /tools/:id/collaborators (public). */
        val publicCollaborators: List<com.lokips.android.data.model.ToolCollaboratorPublic> = emptyList(),
        val versions: List<ToolVersion> = emptyList(),
        val relatedTools: List<Tool> = emptyList(),
        val publisherToolCount: Int = 0,
        /** Viewer's own request state: "none" | "pending" | "accepted" | "rejected". */
        val collaborationStatus: String = "none",
        val isOwner: Boolean = false,
        val isLoading: Boolean = false,
        val isPostingComment: Boolean = false,
        /** Optimistic comments still in flight — shown with a "Posting…" stamp. */
        val pendingCommentIds: Set<String> = emptySet(),
        /** Client-facing copy for a rejected comment; null when nothing failed. */
        val commentError: String? = null,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var loaded = false

    fun load(idOrSlug: String) {
        if (loaded) return
        loaded = true
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val toolDeferred = async { runCatching { toolRepository.fetch(idOrSlug) }.getOrNull() }
            val commentsDeferred = async { runCatching { toolRepository.comments(idOrSlug) }.getOrNull() ?: emptyList() }
            val versionsDeferred = async { runCatching { toolRepository.versions(idOrSlug) }.getOrNull() ?: emptyList() }
            val collaboratorsDeferred = async { runCatching { toolRepository.collaborators(idOrSlug) }.getOrNull() ?: emptyList() }
            val tool = toolDeferred.await()
            val owner = tool != null && tool.ownerId == sessionManager.user?.id
            _ui.update {
                it.copy(
                    tool = tool,
                    comments = commentsDeferred.await(),
                    versions = versionsDeferred.await(),
                    publicCollaborators = collaboratorsDeferred.await(),
                    collaborationStatus = tool?.myCollaborationStatus ?: "none",
                    isOwner = owner,
                    isLoading = false,
                    error = if (tool == null) "Couldn't load tool" else null,
                )
            }
            // Count this visit (server dedups per viewer per hour, and skips
            // the owner). Views used to be zero everywhere because nothing
            // ever recorded them.
            if (tool != null) {
                launch {
                    runCatching { toolRepository.recordView(tool.id) }
                        .onSuccess { fresh -> _ui.update { st -> st.copy(tool = st.tool?.copy(views = fresh)) } }
                }
            }
            // Related tools (same category) + publisher's published-tool count.
            if (tool != null) {
                val related = runCatching {
                    toolRepository.list(category = tool.category, limit = 10)
                }.getOrNull().orEmpty().filter { it.id != tool.id }.take(6)
                val publishedCount = runCatching {
                    toolRepository.list(ownerId = tool.ownerId, limit = 100)
                }.getOrNull()?.count { it.isPublished } ?: 0
                _ui.update { it.copy(relatedTools = related, publisherToolCount = publishedCount) }
            }
        }
    }

    /** Flip to "pending" the moment the request sheet reports success, so the
     *  button locks without waiting for a refetch. */
    fun markRequestSent() = _ui.update { it.copy(collaborationStatus = "pending") }

    fun toggleLike() {
        val tool = _ui.value.tool ?: return
        val next = !tool.isLiked
        _ui.update { it.copy(tool = tool.copy(isLiked = next, likes = tool.likes + if (next) 1 else -1)) }
        viewModelScope.launch {
            val ok = runCatching { if (next) toolRepository.like(tool.id) else toolRepository.unlike(tool.id) }.isSuccess
            if (!ok) _ui.update { it.copy(tool = it.tool?.copy(isLiked = !next, likes = tool.likes)) }
        }
    }

    fun toggleSave() {
        val tool = _ui.value.tool ?: return
        val next = !tool.isSaved
        _ui.update { it.copy(tool = tool.copy(isSaved = next)) }
        viewModelScope.launch {
            val ok = runCatching { if (next) toolRepository.save(tool.id) else toolRepository.unsave(tool.id) }.isSuccess
            if (!ok) _ui.update { it.copy(tool = it.tool?.copy(isSaved = !next)) }
        }
    }

    /**
     * Post a comment OPTIMISTICALLY: the row and the counter move on tap, and
     * the round trip (plus the refetch that gives the comment its real id)
     * happens behind them. Waiting on the server first left the composer looking
     * inert for a second or two after "Post" (client 2026-08-16).
     */
    fun postComment(text: String, onPosted: () -> Unit) {
        val trimmed = text.trim()
        val toolId = _ui.value.tool?.id ?: return
        if (trimmed.isEmpty()) return
        val me = sessionManager.user
        val tempId = "temp-${System.currentTimeMillis()}"
        val optimistic = ToolComment(
            id = tempId,
            content = trimmed,
            createdAt = System.currentTimeMillis(),
            author = UserStub(
                id = me?.id ?: "",
                name = me?.name ?: "You",
                username = me?.username ?: "you",
                avatar = me?.avatar,
                isVerified = me?.isVerified ?: false,
                subscriptionTier = me?.subscriptionTier ?: com.lokips.android.data.model.SubscriptionTier.FREE,
            ),
        )
        // Clear the field now — the comment is already on screen.
        onPosted()
        _ui.update {
            it.copy(
                comments = it.comments + optimistic,
                pendingCommentIds = it.pendingCommentIds + tempId,
                isPostingComment = true,
                tool = it.tool?.copy(comments = it.tool.comments + 1),
                commentError = null,
            )
        }
        viewModelScope.launch {
            val result = runCatching { toolRepository.postComment(toolId, trimmed) }
            if (result.isSuccess) {
                val refreshed = runCatching { toolRepository.comments(toolId) }.getOrNull()
                _ui.update { st ->
                    st.copy(
                        isPostingComment = false,
                        pendingCommentIds = st.pendingCommentIds - tempId,
                        // Swap in the server's list once it's back; until then
                        // the optimistic row is the only copy we have.
                        comments = refreshed ?: st.comments.map { if (it.id == tempId) it.copy(id = "sent-$tempId") else it },
                        tool = st.tool?.copy(comments = refreshed?.size ?: st.tool.comments),
                    )
                }
            } else {
                // Take the row and the count back off, and say why in a sentence.
                _ui.update { st ->
                    st.copy(
                        isPostingComment = false,
                        pendingCommentIds = st.pendingCommentIds - tempId,
                        comments = st.comments.filterNot { it.id == tempId },
                        tool = st.tool?.copy(comments = maxOf(0, (st.tool.comments) - 1)),
                        commentError = result.exceptionOrNull()
                            .userMessage("Your comment didn't go through. Please try again."),
                    )
                }
            }
        }
    }

    /** Dismiss the inline comment error after the screen has shown it. */
    fun clearCommentError() = _ui.update { it.copy(commentError = null) }

    fun report(reason: String, onDone: () -> Unit) {
        val toolId = _ui.value.tool?.id ?: return
        viewModelScope.launch {
            runCatching { toolRepository.report(toolId, reason) }
            onDone()
        }
    }

    fun deleteTool(onDeleted: () -> Unit) {
        val toolId = _ui.value.tool?.id ?: return
        viewModelScope.launch {
            val ok = runCatching { toolRepository.delete(toolId) }.isSuccess
            if (ok) onDeleted()
        }
    }
}
