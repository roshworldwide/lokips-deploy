package com.lokips.android.ui.feature.tools

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.Tool
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Tools / Services marketplace — port of iOS `ToolsListView`. Search capsule +
 * category chips at the top, a 2-up `AIToolCard` grid below. Embedded in the
 * home's "Web Network" tab, so its top bar is a SECTION header (hamburger).
 */
@Composable
fun ToolsListScreen(
    onOpenTool: (String) -> Unit,
    onPublish: () -> Unit,
    onOpenDrawer: () -> Unit,
    onOpenManage: () -> Unit,
    viewModel: ToolsListViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val context = LocalContext.current
    val ui by viewModel.ui.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(colors.background)) {
        ToolsTopBar(onOpenDrawer = onOpenDrawer, onPublish = onPublish)

        SearchRow(
            query = ui.query,
            category = ui.category,
            categories = viewModel.categories,
            onQueryChange = viewModel::onQueryChange,
            onCategorySelect = viewModel::onCategorySelect,
            onOpenManage = onOpenManage,
            onComingSoon = { toast.show("$it is coming soon") },
        )
        CategoryChips(
            categories = viewModel.categories,
            category = ui.category,
            onSelect = viewModel::onCategorySelect,
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading && ui.tools.isEmpty() -> Box(
                Modifier.fillMaxWidth().padding(40.dp),
                Alignment.Center,
            ) { CircularProgressIndicator(color = colors.blue) }

            ui.tools.isEmpty() -> EmptyStateView(
                icon = Icons.Filled.Settings,
                title = "No tools yet",
                message = "Be the first to publish one.",
                actionLabel = "Publish a tool",
                onAction = onPublish,
            )

            else -> LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 10.dp),
            ) {
                items(ui.tools, key = { it.id }) { tool ->
                    AIToolCard(
                        tool = tool,
                        onOpen = { onOpenTool(tool.id) },
                        onToggleLike = { viewModel.toggleLike(tool) },
                        onShare = {
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, viewModel.shareText(tool))
                            }
                            context.startActivity(Intent.createChooser(send, null))
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun ToolsTopBar(onOpenDrawer: () -> Unit, onPublish: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        Icon(
            Icons.Filled.Menu, "Open navigation", tint = colors.ink,
            modifier = Modifier.align(Alignment.CenterStart).size(26.dp).clickable { onOpenDrawer() },
        )
        Text(
            "Services",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Icon(
            Icons.Filled.Add, "Publish a tool", tint = colors.blue,
            modifier = Modifier.align(Alignment.CenterEnd).size(24.dp).clickable { onPublish() },
        )
    }
}

@Composable
private fun SearchRow(
    query: String,
    category: String,
    categories: List<String>,
    onQueryChange: (String) -> Unit,
    onCategorySelect: (String) -> Unit,
    onOpenManage: () -> Unit,
    onComingSoon: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var showAddMenu by remember { mutableStateOf(false) }
    var showFilterMenu by remember { mutableStateOf(false) }
    // Typewriter placeholder phrases (web Marketplace search animation).
    val placeholderPhrases = remember {
        listOf(
            "i want to build a mobile app without coding",
            "i saw this video online, how can I make one?",
            "i want to convert my text to different audio types",
            "i want to create a website without coding",
            "i want to automate my social media posting",
        )
    }
    val animated = rememberTypewriter(placeholderPhrases, active = query.isEmpty())

    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Search capsule (search icon · field · + upload · mic)
        Row(
            modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(50))
                .background(colors.hover)
                .padding(horizontal = 14.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Outlined.Search, null, tint = colors.muted, modifier = Modifier.size(18.dp))
            Box(Modifier.weight(1f)) {
                if (query.isEmpty()) {
                    Text(
                        text = animated.ifEmpty { "Search Web Network..." },
                        style = LokipsType.sans(15),
                        color = colors.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                    cursorBrush = androidx.compose.ui.graphics.SolidColor(colors.blue),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (query.isNotEmpty()) {
                Icon(
                    Icons.Filled.Cancel, "Clear", tint = colors.muted,
                    modifier = Modifier.size(18.dp).clickable { onQueryChange("") },
                )
            }
            Box {
                Icon(
                    Icons.Filled.Add, "Attach", tint = colors.ink,
                    modifier = Modifier.size(20.dp).clickable { showAddMenu = true },
                )
                DropdownMenu(expanded = showAddMenu, onDismissRequest = { showAddMenu = false }) {
                    DropdownMenuItem(text = { Text("Image", color = colors.ink) }, onClick = { showAddMenu = false; onComingSoon("Image analysis") })
                    DropdownMenuItem(text = { Text("File", color = colors.ink) }, onClick = { showAddMenu = false; onComingSoon("File analysis") })
                    DropdownMenuItem(text = { Text("Video", color = colors.ink) }, onClick = { showAddMenu = false; onComingSoon("Video analysis") })
                }
            }
            Icon(
                Icons.Filled.Mic, "Voice search", tint = colors.ink,
                modifier = Modifier.size(18.dp).clickable { onComingSoon("Voice search") },
            )
        }

        // Filter by category
        Box {
            Icon(
                Icons.Outlined.FilterList, "Filter", tint = colors.muted,
                modifier = Modifier.size(40.dp).clickable { showFilterMenu = true }.padding(9.dp),
            )
            DropdownMenu(expanded = showFilterMenu, onDismissRequest = { showFilterMenu = false }) {
                categories.forEach { c ->
                    val selected = (category.isEmpty() && c == "All") || category.equals(c, ignoreCase = true)
                    DropdownMenuItem(
                        text = { Text((if (selected) "✓ " else "") + c, color = colors.ink) },
                        onClick = { showFilterMenu = false; onCategorySelect(if (c == "All") "" else c) },
                    )
                }
            }
        }

        // Manage (gear)
        Box(
            modifier = Modifier.size(40.dp).clip(CircleShape).background(colors.blue).clickable { onOpenManage() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Settings, "Manage projects", tint = Color.White, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
private fun CategoryChips(
    categories: List<String>,
    category: String,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        categories.forEach { c ->
            val selected = (c == "All" && category.isEmpty()) || c.equals(category, ignoreCase = true)
            Text(
                text = c,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (selected) Color.White else colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (selected) colors.blue else colors.hover)
                    .clickable { onSelect(if (c == "All") "" else c.lowercase()) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

/**
 * Web `AIToolCard` — seller header → aspect-video hero → name → 2-line tagline →
 * comment/like/impression bar. Elevated card, 2-up grid.
 */
@Composable
private fun AIToolCard(
    tool: Tool,
    onOpen: () -> Unit,
    onToggleLike: () -> Unit,
    onShare: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 264.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(colors.background)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .clickable { onOpen() },
    ) {
        // Header — publisher info
        Row(
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 8.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            UserAvatar(tool.publisherName ?: tool.name, tool.publisherAvatar, size = 32.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    tool.publisherName ?: "Unknown",
                    style = LokipsType.sans(11, FontWeight.SemiBold),
                    color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                Text(
                    "@${tool.publisherHandle ?: ""}",
                    style = LokipsType.sans(10), color = colors.muted,
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                val cat = tool.category
                if (!cat.isNullOrEmpty()) {
                    Text(
                        cat,
                        style = LokipsType.sans(10, FontWeight.SemiBold),
                        color = colors.blue,
                        modifier = Modifier
                            .padding(top = 1.dp)
                            .clip(RoundedCornerShape(50))
                            .background(colors.blue.copy(alpha = 0.1f))
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
            Icon(Icons.Filled.MoreHoriz, null, tint = colors.muted, modifier = Modifier.size(16.dp))
        }

        // Media — aspect-video hero (px-2)
        HeroImage(tool, Modifier.padding(horizontal = 8.dp).padding(bottom = 8.dp))

        // Content — name + 2-line tagline
        Column(
            modifier = Modifier.padding(horizontal = 10.dp).padding(bottom = 8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(tool.name, style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                tool.tagline.ifEmpty { tool.description },
                style = LokipsType.sans(12), color = colors.muted,
                maxLines = 2, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        Spacer(Modifier.weight(1f))

        // Interaction bar (border-t) — comment · like · views · share
        HorizontalDivider(color = colors.border)
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            FooterStat(Icons.AutoMirrored.Outlined.Chat, tool.comments, colors.muted, Modifier.clickable { onOpen() })
            Spacer(Modifier.weight(1f))
            FooterStat(
                if (tool.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                tool.likes,
                if (tool.isLiked) colors.like else colors.muted,
                Modifier.clickable { onToggleLike() },
            )
            Spacer(Modifier.weight(1f))
            FooterStat(Icons.Outlined.BarChart, tool.saves, colors.muted, Modifier)
            Spacer(Modifier.weight(1f))
            Icon(
                Icons.Outlined.Share, "Share", tint = colors.muted,
                modifier = Modifier.size(15.dp).clickable { onShare() },
            )
        }
    }
}

@Composable
private fun HeroImage(tool: Tool, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Box(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(16f / 9f)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.hover)
            .border(0.5.dp, colors.border, RoundedCornerShape(10.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            tool.name, style = LokipsType.sans(13, FontWeight.SemiBold), color = colors.muted,
            maxLines = 1, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
        if (!tool.image.isNullOrEmpty()) {
            AsyncImage(
                model = tool.image,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
private fun FooterStat(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    count: Int,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = modifier.padding(vertical = 6.dp, horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(15.dp))
        Text(CompactNumber.format(count), style = LokipsType.sans(12), color = colors.muted)
    }
}

/** Typewriter effect: type a phrase, hold, delete, advance — like the web. */
@Composable
private fun rememberTypewriter(phrases: List<String>, active: Boolean): String {
    var text by remember { mutableStateOf("") }
    androidx.compose.runtime.LaunchedEffect(active, phrases) {
        if (!active) { text = ""; return@LaunchedEffect }
        var phraseIdx = 0
        var charIdx = 0
        var deleting = false
        while (true) {
            val phrase = phrases[phraseIdx]
            if (!deleting) {
                if (charIdx < phrase.length) {
                    charIdx += 1
                    text = phrase.substring(0, charIdx)
                    delay(60)
                } else {
                    delay(2000)
                    deleting = true
                }
            } else {
                if (charIdx > 0) {
                    charIdx -= 1
                    text = phrase.substring(0, charIdx)
                    delay(30)
                } else {
                    deleting = false
                    phraseIdx = (phraseIdx + 1) % phrases.size
                }
            }
        }
    }
    return text
}

@HiltViewModel
class ToolsListViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
) : ViewModel() {

    val categories: List<String> = listOf(
        "All", "AI", "Productivity", "Design", "Developer", "Marketing",
        "Finance", "Education", "Analytics", "Other",
    )

    data class UiState(
        val tools: List<Tool> = emptyList(),
        val query: String = "",
        val category: String = "",
        val isLoading: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

    init { load() }

    fun onQueryChange(value: String) {
        _ui.update { it.copy(query = value) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(300)
            load()
        }
    }

    fun onCategorySelect(category: String) {
        _ui.update { it.copy(category = category) }
        load()
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.tools.isEmpty()) }
            val s = _ui.value
            val result = runCatching {
                toolRepository.list(
                    query = s.query.takeIf { it.isNotEmpty() },
                    category = s.category.takeIf { it.isNotEmpty() },
                )
            }.getOrNull()
            _ui.update { it.copy(tools = result ?: it.tools, isLoading = false) }
        }
    }

    /** Optimistic like toggle for a tool card. */
    fun toggleLike(tool: Tool) {
        val idx = _ui.value.tools.indexOfFirst { it.id == tool.id }
        if (idx < 0) return
        val next = !_ui.value.tools[idx].isLiked
        _ui.update { state ->
            val updated = state.tools.toMutableList()
            updated[idx] = updated[idx].copy(isLiked = next, likes = updated[idx].likes + if (next) 1 else -1)
            state.copy(tools = updated)
        }
        viewModelScope.launch {
            val ok = runCatching {
                if (next) toolRepository.like(tool.id) else toolRepository.unlike(tool.id)
            }.isSuccess
            if (!ok) {
                _ui.update { state ->
                    val i = state.tools.indexOfFirst { it.id == tool.id }
                    if (i < 0) return@update state
                    val updated = state.tools.toMutableList()
                    updated[i] = updated[i].copy(isLiked = !next, likes = updated[i].likes + if (next) -1 else 1)
                    state.copy(tools = updated)
                }
            }
        }
    }

    fun shareText(tool: Tool): String {
        val site = tool.websiteUrl
        return if (!site.isNullOrEmpty()) "Check out ${tool.name} on Lokips — $site"
        else "Check out ${tool.name} on Lokips"
    }
}
