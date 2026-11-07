package com.lokips.android.ui.feature.innovation

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.launch

/**
 * Innovation ideas marketplace — port of iOS `InnovationView`. Search capsule +
 * list with inline save toggle; the toolbar lightbulb opens the create sheet.
 * PUSHED from the drawer → back arrow.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InnovationScreen(
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenConversation: (String) -> Unit,
    vm: InnovationViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val scope = rememberCoroutineScope()
    val ui by vm.ui.collectAsStateWithLifecycle()
    var showCreate by remember { mutableStateOf(false) }

    InnovationContent(
        ui = ui,
        currentUserId = vm.currentUserId,
        onBack = onBack,
        onQueryChange = vm::onQueryChange,
        onShareIdea = { showCreate = true },
        onToggleSave = { idea -> vm.toggleSave(idea) },
        onOpenProfile = { handle -> onOpenProfile(handle) },
        onSendMessage = { idea ->
            scope.launch {
                val convId = vm.openConversation(idea.userId)
                if (convId != null) onOpenConversation(convId)
                else toast.show("Could not open the conversation. Please try again.")
            }
        },
    )

    if (showCreate) {
        CreateInnovationIdeaSheet(
            vm = vm,
            onDismiss = { showCreate = false },
            onCreated = { showCreate = false; toast.show("Idea shared") },
        )
    }
}

/**
 * Stateless body of [InnovationScreen] — top bar + "Can We?" tagline + search
 * capsule + ideas list (or loading / empty states). Extracted so the populated
 * feed can be rendered headlessly for screenshot review.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun InnovationContent(
    ui: InnovationViewModel.UiState,
    currentUserId: String?,
    onBack: () -> Unit,
    onQueryChange: (String) -> Unit,
    onShareIdea: () -> Unit,
    onToggleSave: (InnovationIdea) -> Unit,
    onOpenProfile: (String) -> Unit,
    onSendMessage: (InnovationIdea) -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("Innovation", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                IconButton(onClick = onShareIdea) {
                    Icon(Icons.Filled.Lightbulb, "Share an idea", tint = colors.blue)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        // Branded "Can We?" tagline — mirrors web page header (Innovation.tsx:148-151).
        Text(
            "Can We?",
            style = LokipsType.sans(22, FontWeight.SemiBold),
            color = colors.muted,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )

        SearchField(query = ui.query, onQueryChange = onQueryChange)
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.ideas.isEmpty() -> Box(
                Modifier.fillMaxWidth().padding(40.dp),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            ui.ideas.isEmpty() -> com.lokips.android.ui.components.EmptyStateView(
                icon = Icons.Outlined.Lightbulb,
                title = "No ideas yet",
                message = "Be the first to share your IDEA !",
                actionLabel = "Share an idea",
                onAction = onShareIdea,
            )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(ui.ideas, key = { it.id }) { idea ->
                    IdeaRow(
                        idea = idea,
                        currentUserId = currentUserId,
                        onToggleSave = { onToggleSave(idea) },
                        onOpenProfile = { onOpenProfile(idea.authorHandle) },
                        onSendMessage = { onSendMessage(idea) },
                    )
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 60.dp))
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
                Text("Search ideas", style = LokipsType.sans(15), color = colors.muted)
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
                modifier = Modifier.size(18.dp).iconClickable { onQueryChange("") },
            )
        }
    }
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun IdeaRow(
    idea: InnovationIdea,
    currentUserId: String?,
    onToggleSave: () -> Unit,
    onOpenProfile: () -> Unit,
    onSendMessage: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val noRipple = remember { MutableInteractionSource() }
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        UserAvatar(
            name = idea.authorName,
            imageUrl = idea.authorAvatar,
            size = 40.dp,
            modifier = Modifier.clickable(noRipple, null) { onOpenProfile() },
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                NameWithBadges(
                    text = idea.authorName,
                    isVerified = idea.authorIsVerified,
                    tier = idea.authorPlan,
                    style = LokipsType.sans(13, FontWeight.SemiBold),
                    color = colors.ink,
                    modifier = Modifier.weight(1f, fill = false).clickable(noRipple, null) { onOpenProfile() },
                )
                Text("@${idea.authorHandle}", fontSize = 12.sp, fontFamily = InterFamily, color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("·", color = colors.muted)
                Text(RelativeTime.short(idea.createdAt), fontSize = 12.sp, fontFamily = InterFamily, color = colors.muted)
            }
            Text(idea.title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
            if (idea.body.isNotEmpty()) {
                Text(idea.body, style = LokipsType.sans(14), color = colors.ink, maxLines = 4, overflow = TextOverflow.Ellipsis)
            }
            if (idea.tags.isNotEmpty()) {
                androidx.compose.foundation.layout.FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    idea.tags.forEach { tag ->
                        Text(
                            "#$tag",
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

            // Send Message — shown only when signed in and viewing someone else's idea (Innovation.tsx:198-203).
            if (currentUserId != null && currentUserId != idea.userId && idea.userId.isNotEmpty()) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(colors.blue)
                            .clickable { onSendMessage() }
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.Send,
                            null,
                            tint = colors.onBrand,
                            modifier = Modifier.size(16.dp),
                        )
                        Text("Send Message", style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.onBrand)
                    }
                }
            }
        }
        Spacer(Modifier.size(8.dp))
        Icon(
            if (idea.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
            if (idea.isSaved) "Saved" else "Save",
            tint = if (idea.isSaved) colors.blue else colors.muted,
            modifier = Modifier.size(34.dp).iconClickable { onToggleSave() }.padding(8.dp),
        )
    }
}
