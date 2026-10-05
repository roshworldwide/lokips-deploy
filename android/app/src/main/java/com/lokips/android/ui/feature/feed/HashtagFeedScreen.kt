package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tag
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.PostCardSkeleton
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

private enum class HashtagTab { POSTS, TOOLS, PEOPLE }
private enum class HashtagFilter { TOP, LATEST }

/**
 * Hashtag search results — port of web `HashtagSearch`. Editable search field,
 * three tabs (Posts / AI Tools / People), Top·Latest sort pills for the Posts and
 * AI Tools tabs, and per-tab empty states.
 */
@Composable
fun HashtagFeedScreen(
    tag: String,
    onBack: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenTool: (String) -> Unit = {},
    viewModel: HashtagFeedViewModel = hiltViewModel(),
) {
    LaunchedEffect(tag) { viewModel.load(tag) }

    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val postsLoading by viewModel.postsLoading.collectAsStateWithLifecycle()
    val tools by viewModel.tools.collectAsStateWithLifecycle()
    val toolsLoading by viewModel.toolsLoading.collectAsStateWithLifecycle()
    val people by viewModel.people.collectAsStateWithLifecycle()
    val peopleLoading by viewModel.peopleLoading.collectAsStateWithLifecycle()
    val followed by viewModel.followed.collectAsStateWithLifecycle()
    val requested by viewModel.requested.collectAsStateWithLifecycle()

    HashtagFeedContent(
        tag = tag,
        posts = posts,
        postsLoading = postsLoading,
        tools = tools,
        toolsLoading = toolsLoading,
        people = people,
        peopleLoading = peopleLoading,
        followed = followed,
        requested = requested,
        onBack = onBack,
        onOpenPost = onOpenPost,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenTool = onOpenTool,
        onSubmitQuery = { viewModel.load(it, force = true) },
        onToggleFollow = { viewModel.toggleFollow(it) },
    )
}

/** Stateless body of [HashtagFeedScreen] — search field, three tabs, sort pills, results. */
@Composable
internal fun HashtagFeedContent(
    tag: String,
    posts: List<Post>,
    postsLoading: Boolean,
    tools: List<Tool>,
    toolsLoading: Boolean,
    people: List<User>,
    peopleLoading: Boolean,
    followed: Set<String>,
    onBack: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenTool: (String) -> Unit,
    onSubmitQuery: (String) -> Unit,
    onToggleFollow: (User) -> Unit,
    /** Private accounts with a pending follow request — their button reads "Requested". */
    requested: Set<String> = emptySet(),
) {
    val colors = LokipsTheme.colors

    var query by remember(tag) { mutableStateOf(tag) }
    var activeTab by remember { mutableStateOf(HashtagTab.POSTS) }
    var filter by remember { mutableStateOf(HashtagFilter.TOP) }
    val keyboard = LocalSoftwareKeyboardController.current

    val display = "#" + query.removePrefix("#").trim()

    val sortedPosts = remember(posts, filter) {
        when (filter) {
            HashtagFilter.TOP -> posts.sortedByDescending {
                it.likes * 1.0 + it.reposts * 2.0 + it.comments * 1.5 + it.shares * 1.0
            }
            HashtagFilter.LATEST -> posts.sortedByDescending { it.createdAt }
        }
    }
    val sortedTools = remember(tools, filter) {
        when (filter) {
            HashtagFilter.TOP -> tools.sortedByDescending { it.likes * 2.0 + it.comments * 0.5 + it.saves * 3.0 }
            HashtagFilter.LATEST -> tools.sortedByDescending { it.createdAt }
        }
    }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        // Header — back arrow + editable search field pre-filled with the query.
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink,
                modifier = Modifier.size(24.dp).clickable(remember { MutableInteractionSource() }, null) { onBack() },
            )
            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(50))
                    .background(colors.hover)
                    .border(1.dp, colors.border, RoundedCornerShape(50))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(18.dp))
                Box(Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text("Search Lokips", style = LokipsType.sans(15), color = colors.muted)
                    }
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it },
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = {
                            keyboard?.hide()
                            if (query.isNotBlank()) onSubmitQuery(query)
                        }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
        HorizontalDivider(color = colors.border)

        // Three-tab selector.
        Row(Modifier.fillMaxWidth()) {
            TabButton("Posts", activeTab == HashtagTab.POSTS, Modifier.weight(1f)) { activeTab = HashtagTab.POSTS }
            TabButton("AI Tools", activeTab == HashtagTab.TOOLS, Modifier.weight(1f)) { activeTab = HashtagTab.TOOLS }
            TabButton("People", activeTab == HashtagTab.PEOPLE, Modifier.weight(1f)) { activeTab = HashtagTab.PEOPLE }
        }
        HorizontalDivider(color = colors.border)

        // Top / Latest sort pills — shown for Posts and AI Tools tabs.
        if (activeTab == HashtagTab.POSTS || activeTab == HashtagTab.TOOLS) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                FilterPill("Top", filter == HashtagFilter.TOP) { filter = HashtagFilter.TOP }
                FilterPill("Latest", filter == HashtagFilter.LATEST) { filter = HashtagFilter.LATEST }
            }
            HorizontalDivider(color = colors.border)
        }

        LazyColumn(Modifier.fillMaxSize()) {
            when (activeTab) {
                HashtagTab.POSTS -> when {
                    postsLoading && posts.isEmpty() -> items(4) {
                        PostCardSkeleton()
                        HorizontalDivider(color = colors.border)
                    }
                    posts.isEmpty() -> item {
                        EmptyStateView(
                            icon = Icons.Filled.Tag,
                            title = "No posts found for \"$display\"",
                            modifier = Modifier.padding(top = 40.dp),
                        )
                    }
                    else -> items(sortedPosts, key = { it.id }) { post ->
                        PostCardView(
                            post = post,
                            onOpenDetail = { onOpenPost(it.id) },
                            onOpenProfile = onOpenProfile,
                            onOpenHashtag = onOpenHashtag,
                        )
                    }
                }

                HashtagTab.TOOLS -> when {
                    toolsLoading && tools.isEmpty() -> item { LoadingRow() }
                    tools.isEmpty() -> item {
                        EmptyStateView(
                            icon = Icons.Outlined.AutoAwesome,
                            title = "No AI tools found for \"$display\"",
                            modifier = Modifier.padding(top = 40.dp),
                        )
                    }
                    else -> items(sortedTools, key = { it.id }) { tool ->
                        ToolRow(tool = tool, onOpen = { onOpenTool(tool.slug) })
                        HorizontalDivider(color = colors.border)
                    }
                }

                HashtagTab.PEOPLE -> when {
                    peopleLoading && people.isEmpty() -> item { LoadingRow() }
                    people.isEmpty() -> item {
                        EmptyStateView(
                            icon = Icons.Outlined.Group,
                            title = "No recommendations found for '$display'. Try a different search.",
                            modifier = Modifier.padding(top = 40.dp),
                        )
                    }
                    else -> items(people, key = { it.id }) { user ->
                        PersonRow(
                            user = user,
                            isFollowing = user.id in followed,
                            isRequested = user.id in requested,
                            onOpenProfile = { onOpenProfile(user.username) },
                            onToggleFollow = { onToggleFollow(user) },
                        )
                        HorizontalDivider(color = colors.border)
                    }
                }
            }
        }
    }
}

@Composable
private fun TabButton(title: String, active: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .clickable(remember { MutableInteractionSource() }, null) { onClick() }
            .padding(vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            title,
            style = LokipsType.sans(15, FontWeight.Medium),
            color = if (active) colors.ink else colors.muted,
        )
        Box(
            Modifier
                .padding(top = 8.dp)
                .size(width = 40.dp, height = 3.dp)
                .clip(RoundedCornerShape(50))
                .background(if (active) colors.blue else Color.Transparent),
        )
    }
}

@Composable
private fun FilterPill(title: String, active: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        title,
        style = LokipsType.sans(13, FontWeight.SemiBold),
        color = if (active) colors.background else colors.muted,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (active) colors.ink else Color.Transparent)
            .border(1.dp, if (active) Color.Transparent else colors.border, RoundedCornerShape(50))
            .clickable(remember { MutableInteractionSource() }, null) { onClick() }
            .padding(horizontal = 20.dp, vertical = 8.dp),
    )
}

@Composable
private fun LoadingRow() {
    Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
        CircularProgressIndicator(color = LokipsTheme.colors.blue)
    }
}

@Composable
private fun ToolRow(tool: Tool, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(remember { MutableInteractionSource() }, null) { onOpen() }
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(tool.name, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            tool.category?.let { cat ->
                Text(
                    cat,
                    style = LokipsType.sans(11, FontWeight.SemiBold),
                    color = colors.blue,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(colors.blue.copy(alpha = 0.12f))
                        .padding(horizontal = 8.dp, vertical = 2.dp),
                )
            }
        }
        val subtitle = tool.tagline.ifBlank { tool.description }
        if (subtitle.isNotBlank()) {
            Text(subtitle, style = LokipsType.sans(14), color = colors.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("${CompactNumber.format(tool.likes)} likes", style = LokipsType.sans(12), color = colors.muted)
            Text("${CompactNumber.format(tool.saves)} saves", style = LokipsType.sans(12), color = colors.muted)
        }
    }
}

@Composable
private fun PersonRow(
    user: User,
    isFollowing: Boolean,
    isRequested: Boolean,
    onOpenProfile: () -> Unit,
    onToggleFollow: () -> Unit,
) {
    val colors = LokipsTheme.colors
    // A pending request to a private account is outlined like "Following".
    val outlined = isFollowing || isRequested
    Row(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.weight(1f).clickable(remember { MutableInteractionSource() }, null) { onOpenProfile() },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(user.name, user.avatar, size = 44.dp)
            Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(user.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("@${user.username}", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
                if (user.bio.isNotBlank()) {
                    Text(user.bio, style = LokipsType.sans(13), color = colors.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        Text(
            text = when {
                isFollowing -> "Following"
                isRequested -> "Requested"
                else -> "Follow"
            },
            style = LokipsType.sans(13, FontWeight.Bold),
            color = if (outlined) colors.ink else colors.onBrand,
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(if (outlined) Color.Transparent else colors.blue)
                .border(1.dp, if (outlined) colors.border else Color.Transparent, RoundedCornerShape(50))
                .clickable(remember { MutableInteractionSource() }, null) { onToggleFollow() }
                .padding(horizontal = 16.dp, vertical = 7.dp),
        )
    }
}
