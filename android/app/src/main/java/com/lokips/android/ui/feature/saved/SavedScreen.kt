package com.lokips.android.ui.feature.saved

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Lightbulb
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.feature.opinions.TopicMark
import com.lokips.android.ui.feature.opinions.formatCount
import com.lokips.android.ui.feature.tools.AIToolCard
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Saved bookmarks: Posts, Tools, Opinions (Ideas is hidden) — port of iOS
 * `SavedView`. Segmented control on top, scroll list below. PUSHED → back arrow.
 *
 * Saved posts reuse [PostCardView] against the shared [LocalFeedStore] so
 * engagement stays live (the VM caches them into the store on load).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SavedScreen(
    onBack: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenTool: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenLTopic: (slug: String) -> Unit,
    onOpenOpinion: (slug: String, opinionId: String) -> Unit,
    vm: SavedViewModel = hiltViewModel(),
) {
    val store = LocalFeedStore.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    LaunchedEffect(ui.tab) { vm.loadCurrent() }
    // Cache saved posts into the SSOT so PostCardView can resolve them live.
    LaunchedEffect(ui.posts) { if (ui.posts.isNotEmpty()) store.cache(ui.posts) }

    SavedContent(
        ui = ui,
        onBack = onBack,
        onSelectTab = vm::selectTab,
        onOpenPost = onOpenPost,
        onOpenTool = onOpenTool,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenLTopic = onOpenLTopic,
        onOpenOpinion = onOpenOpinion,
    )
}

/** Stateless body of [SavedScreen] — segmented tabs over the saved lists. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SavedContent(
    ui: SavedViewModel.UiState,
    onBack: () -> Unit,
    onSelectTab: (SavedTab) -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenTool: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenLTopic: (slug: String) -> Unit = {},
    onOpenOpinion: (slug: String, opinionId: String) -> Unit = { _, _ -> },
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Column {
                    Text(
                        "Saved (${ui.posts.size})",
                        style = LokipsType.sans(17, FontWeight.SemiBold),
                        color = colors.ink,
                    )
                    Text(
                        "Posts you've saved for later",
                        style = LokipsType.sans(12),
                        color = colors.muted,
                    )
                }
            },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            SavedTab("Posts", ui.tab == SavedTab.POSTS, Modifier.weight(1f)) { onSelectTab(SavedTab.POSTS) }
            SavedTab("Tools", ui.tab == SavedTab.TOOLS, Modifier.weight(1f)) { onSelectTab(SavedTab.TOOLS) }
            // Ideas hidden along with the Innovation section.
            // SavedTab("Ideas", ui.tab == SavedTab.IDEAS, Modifier.weight(1f)) { onSelectTab(SavedTab.IDEAS) }
            SavedTab("Opinions", ui.tab == SavedTab.OPINIONS, Modifier.weight(1f)) { onSelectTab(SavedTab.OPINIONS) }
        }
        HorizontalDivider(color = colors.border)

        when (ui.tab) {
            SavedTab.POSTS -> PostsList(ui, onOpenPost, onOpenProfile, onOpenHashtag)
            SavedTab.TOOLS -> ToolsList(ui, onOpenTool)
            SavedTab.IDEAS -> IdeasList(ui)
            SavedTab.OPINIONS -> OpinionsList(ui, onOpenLTopic, onOpenOpinion)
        }
    }
}

@Composable
private fun SavedTab(title: String, isSelected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier.clickable { onClick() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            title,
            style = LokipsType.sans(15, if (isSelected) FontWeight.Bold else FontWeight.Normal),
            color = if (isSelected) colors.ink else colors.muted,
        )
        Box(
            Modifier
                .size(width = 40.dp, height = 3.dp)
                .clip(RoundedCornerShape(50))
                .background(if (isSelected) colors.blue else Color.Transparent),
        )
    }
}

@Composable
private fun PostsList(
    ui: SavedViewModel.UiState,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
) {
    when {
        ui.isLoading && ui.posts.isEmpty() -> Loading()
        ui.error != null && ui.posts.isEmpty() -> ErrorState(ui.error)
        ui.posts.isEmpty() -> EmptyStateView(
            icon = Icons.Outlined.BookmarkBorder,
            title = "No saved items yet",
            message = "When you save posts, they'll appear here. Save items by clicking the bookmark icon.",
        )
        else -> {
            val store = LocalFeedStore.current
            val byId by store.postsById.collectAsStateWithLifecycle()
            LazyColumn(Modifier.fillMaxSize()) {
                items(ui.posts, key = { it.id }) { saved ->
                    // Resolve live from the store (falls back to the loaded copy).
                    val post = byId[saved.id] ?: saved
                    PostCardView(
                        post = post,
                        onOpenDetail = { onOpenPost(it.id) },
                        onOpenProfile = onOpenProfile,
                        onOpenHashtag = onOpenHashtag,
                    )
                }
            }
        }
    }
}

/** Saved tools render as the same 2-up [AIToolCard] grid as the Tools tab. A
 *  lazy grid is safe here — unlike the tool-detail page, no scrolling parent. */
@Composable
private fun ToolsList(ui: SavedViewModel.UiState, onOpenTool: (String) -> Unit) {
    when {
        ui.isLoading && ui.tools.isEmpty() -> Loading()
        ui.error != null && ui.tools.isEmpty() -> ErrorState(ui.error)
        ui.tools.isEmpty() -> EmptyStateView(
            icon = Icons.Filled.Build,
            title = "No saved tools",
            message = "Tap save on any tool to keep it here.",
        )
        else -> LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            modifier = Modifier.fillMaxSize(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
        ) {
            items(ui.tools, key = { it.id }) { tool ->
                AIToolCard(tool = tool, onOpen = { onOpenTool(tool.id) })
            }
        }
    }
}

@Composable
private fun IdeasList(ui: SavedViewModel.UiState) {
    val colors = LokipsTheme.colors
    when {
        ui.isLoading && ui.ideas.isEmpty() -> Loading()
        ui.error != null && ui.ideas.isEmpty() -> ErrorState(ui.error)
        ui.ideas.isEmpty() -> EmptyStateView(
            icon = Icons.Outlined.Lightbulb,
            title = "No saved ideas",
            message = "Save an idea from the Innovation tab to keep it here.",
        )
        else -> LazyColumn(Modifier.fillMaxSize()) {
            items(ui.ideas, key = { it.id }) { idea ->
                IdeaRow(idea)
                HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
            }
        }
    }
}

@Composable
private fun IdeaRow(idea: InnovationIdea) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(idea.authorName, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.ink)
            Text("@${idea.authorHandle}", style = LokipsType.sans(12), color = colors.muted)
        }
        Text(idea.title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
        if (idea.body.isNotEmpty()) {
            Text(idea.body, style = LokipsType.sans(13), color = colors.ink, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
    }
}

/**
 * Saved L.Topics, then saved opinions (web `SavedOpinions`). Each is saved on
 * its own: an opinion's topic only shows here if the topic itself was saved.
 */
@Composable
private fun OpinionsList(
    ui: SavedViewModel.UiState,
    onOpenLTopic: (String) -> Unit,
    onOpenOpinion: (String, String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val topics = ui.savedTopics
    val opinions = ui.savedOpinions.filter { it.topic != null }
    val empty = topics.isEmpty() && opinions.isEmpty()
    when {
        ui.isLoading && empty -> Loading()
        ui.error != null && empty -> ErrorState(ui.error)
        empty -> EmptyStateView(
            icon = Icons.Outlined.BookmarkBorder,
            title = "No saved opinions yet",
            message = "Save an L.Topic or an opinion with its bookmark and it'll show up here.",
        )
        else -> LazyColumn(Modifier.fillMaxSize()) {
            if (topics.isNotEmpty()) {
                item(key = "h-topics") { GroupHeader("L.Topics", topics.size) }
                items(topics, key = { "t-${it.id}" }) { topic ->
                    SavedTopicRow(topic) { onOpenLTopic(topic.slug) }
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                }
            }
            if (opinions.isNotEmpty()) {
                item(key = "h-opinions") { GroupHeader("Opinions", opinions.size) }
                items(opinions, key = { "o-${it.id}" }) { opinion ->
                    SavedOpinionRow(opinion) { onOpenOpinion(opinion.topic!!.slug, opinion.id) }
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
                }
            }
        }
    }
}

@Composable
private fun GroupHeader(label: String, count: Int) {
    Text(
        "$label ($count)",
        style = LokipsType.sans(13, FontWeight.SemiBold),
        color = LokipsTheme.colors.muted,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp),
    )
}

/** Topic name, opinion count, description; tap opens the L.Topic. */
@Composable
private fun SavedTopicRow(topic: LTopic, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TopicMark(topic.name, topic.logo)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(topic.name, style = LokipsType.sans(15, FontWeight.Bold), color = colors.blue, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${formatCount(topic.opinionCount)} opinions", style = LokipsType.sans(12), color = colors.muted)
            Text(topic.description, style = LokipsType.sans(13), color = colors.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Parent topic + score, then the opinion text; tap opens the opinion inside its L.Topic. */
@Composable
private fun SavedOpinionRow(opinion: Opinion, onOpen: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                opinion.topic?.name.orEmpty(),
                style = LokipsType.sans(13, FontWeight.Bold),
                color = colors.blue,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text("${formatCount(opinion.score)} score", style = LokipsType.sans(12), color = colors.muted)
        }
        Text(opinion.text, style = LokipsType.sans(15), color = colors.ink, maxLines = 4, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun Loading() {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
        CircularProgressIndicator(color = colors.blue)
    }
}

@Composable
private fun ErrorState(message: String?) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxSize().padding(40.dp), Alignment.Center) {
        Text(
            message ?: "Failed to load saved posts",
            style = LokipsType.sans(14),
            color = colors.error,
        )
    }
}
