package com.lokips.android.ui.feature.tools

import com.lokips.android.ui.components.iconClickable
import com.lokips.android.ui.components.LokipsIcons
import android.content.Intent
import android.net.Uri
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.StartOffset
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.MediaAnalysisResult
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.Tool
import com.lokips.android.data.repository.MediaAnalysisRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.shimmer
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Tools / Services marketplace — port of the web `Marketplace` page ("Web
 * Network" tab). Search capsule (with autocomplete + voice) · category filter ·
 * grid heading + count · AI-insight/NLP search states · a 2-up `AIToolCard` grid.
 * Embedded in the home's "Web Network" tab, so its top bar is a SECTION header.
 */
@Composable
fun ToolsListScreen(
    onOpenTool: (String) -> Unit,
    onPublish: () -> Unit,
    onOpenDrawer: () -> Unit,
    onOpenManage: () -> Unit,
    viewModel: ToolsListViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    // Voice search goes through the system recognizer activity (same as
    // SearchScreen): no RECORD_AUDIO permission needed — the manifest declares
    // none on purpose, so an in-process SpeechRecognizer was denied instantly.
    val voiceLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == android.app.Activity.RESULT_OK) {
            result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()?.takeIf { it.isNotBlank() }
                ?.let { viewModel.setQueryAndSubmit(it) }
        }
    }

    // ── Web Network media analysis: "+" → sheet → (consent) → system picker ──
    var showUploadSheet by remember { mutableStateOf(false) }
    var pendingConsentKind by remember { mutableStateOf<PostMediaType?>(null) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.onMediaPicked(it, PostMediaType.IMAGE) { msg -> toast.show(msg) } }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let { viewModel.onMediaPicked(it, PostMediaType.VIDEO) { msg -> toast.show(msg) } }
    }
    fun openMediaPicker(kind: PostMediaType) {
        if (kind == PostMediaType.VIDEO) {
            videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
        } else {
            imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
        }
    }
    fun pickMedia(kind: PostMediaType) {
        showUploadSheet = false
        if (viewModel.hasMediaConsent()) openMediaPicker(kind) else pendingConsentKind = kind
    }

    Box(Modifier.fillMaxSize()) {
        ToolsListContent(
            ui = ui,
            categories = viewModel.categories,
            onQueryChange = viewModel::onQueryChange,
            onSubmit = viewModel::submitSearch,
            onSelectSuggestion = viewModel::selectSuggestion,
            onCategorySelect = viewModel::onCategorySelect,
            onOpenTool = onOpenTool,
            onToggleLike = viewModel::toggleLike,
            onShare = { shareTool(context, viewModel, it) },
            onOpenDrawer = onOpenDrawer,
            onPublish = onPublish,
            onOpenManage = onOpenManage,
            onVoice = {
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_PROMPT, "Search Web Network")
                runCatching { voiceLauncher.launch(intent) }
                    .onFailure { toast.show("Voice search isn't available on this device") }
            },
            onLoadMore = viewModel::loadMore,
            onAddMedia = { showUploadSheet = true },
            onRemoveMedia = viewModel::clearMedia,
            onRetryMedia = viewModel::runMediaAnalysis,
        )

        if (showUploadSheet) {
            UploadMediaSheet(
                videoHint = "Max 60 sec, 25MB · MP4 or MOV",
                imageHint = "Max 5MB · JPG, PNG or WebP",
                onPickVideo = { pickMedia(PostMediaType.VIDEO) },
                onPickImage = { pickMedia(PostMediaType.IMAGE) },
                onDismiss = { showUploadSheet = false },
            )
        }

        pendingConsentKind?.let { kind ->
            MediaConsentDialog(
                onAgree = { viewModel.recordMediaConsent(); pendingConsentKind = null; openMediaPicker(kind) },
                onCancel = { pendingConsentKind = null },
            )
        }
    }
}

/**
 * STATELESS marketplace body — top bar, search capsule, category chips and the
 * browse/search/empty content. All data + events arrive as params (no VM /
 * context / voice access), so the screenshot test renders it directly.
 */
@Composable
internal fun ToolsListContent(
    ui: ToolsListViewModel.UiState,
    categories: List<String>,
    onQueryChange: (String) -> Unit = {},
    onSubmit: () -> Unit = {},
    onSelectSuggestion: (String) -> Unit = {},
    onCategorySelect: (String) -> Unit = {},
    onOpenTool: (String) -> Unit = {},
    onToggleLike: (Tool) -> Unit = {},
    onShare: (Tool) -> Unit = {},
    onOpenDrawer: () -> Unit = {},
    onPublish: () -> Unit = {},
    onOpenManage: () -> Unit = {},
    onVoice: () -> Unit = {},
    onLoadMore: () -> Unit = {},
    onAddMedia: () -> Unit = {},
    onRemoveMedia: () -> Unit = {},
    onRetryMedia: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            ToolsTopBar(onOpenDrawer = onOpenDrawer, onPublish = onPublish)

            SearchRow(
                submitted = ui.searchSubmitted,
                query = ui.query,
                suggestions = ui.suggestions,
                categories = categories,
                category = ui.category,
                onQueryChange = onQueryChange,
                onSubmit = onSubmit,
                onSelectSuggestion = onSelectSuggestion,
                onCategorySelect = onCategorySelect,
                onOpenManage = onOpenManage,
                onVoice = onVoice,
                onAddMedia = onAddMedia,
            )
            // Attached media — stays visible after the answer so the file can be
            // swapped or removed without leaving the results (web parity).
            if (ui.media != null && !ui.mediaBusy) {
                MediaChip(kind = ui.media.kind, name = ui.media.name, sizeBytes = ui.media.sizeBytes, onRemove = onRemoveMedia)
                Spacer(Modifier.height(6.dp))
            }
            CategoryChips(
                categories = categories,
                category = ui.category,
                onSelect = onCategorySelect,
            )
            HorizontalDivider(color = colors.border)

            val searching = ui.query.isNotBlank() && ui.searchSubmitted
            when {
                ui.mediaActive -> MediaAnalysisSection(
                    kind = ui.media?.kind ?: PostMediaType.IMAGE,
                    busy = ui.mediaBusy,
                    uploadPct = ui.uploadPct,
                    error = ui.mediaError,
                    limitHit = ui.mediaLimitHit,
                    result = ui.mediaResult,
                    onOpenTool = onOpenTool,
                    onToggleLike = onToggleLike,
                    onShare = onShare,
                    onRetry = onRetryMedia,
                )

                // A submitted search ALWAYS renders through SearchContent so it
                // gets the search loading animation — the generic browse spinner
                // used to win whenever the catalogue hadn't loaded yet.
                searching -> SearchContent(ui = ui, onOpenTool = onOpenTool, onToggleLike = onToggleLike, onShare = onShare)

                ui.isLoading && ui.tools.isEmpty() -> Box(
                    Modifier.fillMaxWidth().padding(40.dp),
                    Alignment.Center,
                ) { CircularProgressIndicator(color = colors.blue) }

                ui.tools.isEmpty() -> EmptyStateView(
                    icon = Icons.Outlined.Search,
                    title = "No tools found",
                    message = "Try adjusting your search terms or filters to find what you're looking for.",
                )

                else -> Column(Modifier.fillMaxSize()) {
                    GridHeading(
                        title = if (ui.category.isEmpty()) "All Tools" else "${ui.category} Tools",
                        count = ui.tools.size,
                    )
                    ToolsGrid(
                        tools = ui.tools,
                        isLoadingMore = ui.isLoadingMore,
                        hasMore = ui.hasMore,
                        onLoadMore = onLoadMore,
                        onOpenTool = onOpenTool,
                        onToggleLike = onToggleLike,
                        onShare = onShare,
                    )
                }
            }
        }
    }
}

private fun shareTool(context: android.content.Context, vm: ToolsListViewModel, tool: Tool) {
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, vm.shareText(tool))
    }
    context.startActivity(Intent.createChooser(send, null))
}

/** Search-submitted body: NLP coming-soon OR count + AI insight + results grid. */
@Composable
private fun SearchContent(
    ui: ToolsListViewModel.UiState,
    onOpenTool: (String) -> Unit,
    onToggleLike: (Tool) -> Unit,
    onShare: (Tool) -> Unit,
) {
    val colors = LokipsTheme.colors
    if (ui.isNLP) {
        NlpComingSoon(ui.query)
        return
    }
    // Loading — held until the AI insight + guidance are generated, so tools
    // never pop in before the text (matches iOS).
    // The copy + animation here are the client's (2026-08-16, issue 10): a bare
    // spinner over "Generating AI insight and guidance" read as though the tools
    // weren't part of the wait, when the whole surface lands at once.
    if (ui.isLoading) {
        SearchLoadingState()
        return
    }

    if (ui.tools.isEmpty()) {
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                Text("No results for \"${ui.query}\"", style = LokipsType.sans(13), color = colors.muted)
            }
            if (ui.insightContent != null) {
                AiInsightCard(title = ui.insightTitle ?: "", content = ui.insightContent)
            }
            EmptyStateView(
                icon = Icons.Outlined.Search,
                title = "No tools found",
                message = "Try different keywords or browse all tools",
            )
        }
        return
    }

    // One scrollable grid: full-span header items (count + insight cards),
    // then either category-grouped sections (AI-planned workflow) or a flat
    // grid. iOS order: AI Insight, then Guidance, then Recommended tools,
    // then the tool cards from the Lokips database.
    val structured = ui.aiInsight
    val byId = remember(ui.tools) { ui.tools.associateBy { it.id } }
    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 10.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }, key = "count") {
            Text(
                "${ui.tools.size} result${if (ui.tools.size != 1) "s" else ""} for \"${ui.query}\"",
                style = LokipsType.sans(13), color = colors.muted,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
        }
        if (structured != null) {
            item(span = { GridItemSpan(maxLineSpan) }, key = "structured-insight") {
                StructuredInsightBlock(structured)
            }
            val shown = HashSet<String>()
            structured.sections.forEach { section ->
                val sectionTools = section.toolIds.mapNotNull { byId[it] }.filter { shown.add(it.id) }
                if (sectionTools.isNotEmpty()) {
                    item(span = { GridItemSpan(maxLineSpan) }, key = "hdr-${section.category}") {
                        Text(
                            section.category,
                            style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink,
                            modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
                        )
                    }
                    items(sectionTools, key = { it.id }) { tool ->
                        AIToolCard(
                            tool = tool,
                            onOpen = { onOpenTool(tool.id) },
                            onToggleLike = { onToggleLike(tool) },
                            onShare = { onShare(tool) },
                        )
                    }
                }
            }
            val rest = ui.tools.filter { it.id !in shown }
            if (rest.isNotEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, key = "hdr-more") {
                    Text(
                        "More results",
                        style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                }
                items(rest, key = { it.id }) { tool ->
                    AIToolCard(
                        tool = tool,
                        onOpen = { onOpenTool(tool.id) },
                        onToggleLike = { onToggleLike(tool) },
                        onShare = { onShare(tool) },
                    )
                }
            }
        } else {
            if (ui.insightContent != null) {
                item(span = { GridItemSpan(maxLineSpan) }, key = "prose-insight") {
                    AiInsightCard(title = ui.insightTitle ?: "", content = ui.insightContent)
                }
            }
            item(span = { GridItemSpan(maxLineSpan) }, key = "hdr-flat") {
                Text(
                    "🔧 Tools & Projects on Lokips",
                    style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
            items(ui.tools, key = { it.id }) { tool ->
                AIToolCard(
                    tool = tool,
                    onOpen = { onOpenTool(tool.id) },
                    onToggleLike = { onToggleLike(tool) },
                    onShare = { onShare(tool) },
                )
            }
        }
    }
}

/**
 * Web Network search loading — the client's copy ("Loading best Tools &
 * generating Guidance for you") over a purpose-built animation instead of a
 * bare spinner (client 2026-08-16, issue 10).
 *
 * Three layers, all driven by one infinite transition so they stay in step:
 * a breathing AI mark with an expanding halo, a shimmering progress rail, and
 * shimmer placeholders shaped exactly like what is about to land — the AI
 * Insight card, the Guidance card, and the first row of the 2-up tool grid. The
 * skeleton is what makes the wait read as "the tools are coming too".
 */
@Composable
private fun SearchLoadingState() {
    val colors = LokipsTheme.colors
    val transition = rememberInfiniteTransition(label = "tools-search-loading")
    val pulse by transition.animateFloat(
        initialValue = 0.88f,
        targetValue = 1.10f,
        animationSpec = infiniteRepeatable(tween(900, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "pulse",
    )
    val halo by transition.animateFloat(
        initialValue = 0.9f,
        targetValue = 1.45f,
        animationSpec = infiniteRepeatable(tween(1400, easing = FastOutSlowInEasing), RepeatMode.Restart),
        label = "halo",
    )
    val skeleton = colors.muted.copy(alpha = 0.14f)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Breathing AI mark: a halo ring expands out of it and fades, the way a
        // radar sweep does, so the wait feels like work in progress.
        Box(Modifier.size(84.dp), contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .size(64.dp)
                    .scale(halo)
                    .clip(CircleShape)
                    .background(colors.blue.copy(alpha = (0.22f * (1.45f - halo) / 0.55f).coerceIn(0f, 0.22f))),
            )
            Box(
                Modifier
                    .size(58.dp)
                    .scale(pulse)
                    .clip(CircleShape)
                    .background(colors.blue.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.AutoAwesome, null, tint = colors.blue, modifier = Modifier.size(26.dp))
            }
        }

        Text(
            "Loading best Tools & generating Guidance for you",
            style = LokipsType.sans(16, FontWeight.SemiBold),
            color = colors.ink,
            textAlign = TextAlign.Center,
        )

        // Three dots, one phase apart — the "still thinking" tell.
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            repeat(3) { index ->
                val dot by transition.animateFloat(
                    initialValue = 0.3f,
                    targetValue = 1f,
                    animationSpec = infiniteRepeatable(
                        tween(560, easing = FastOutSlowInEasing),
                        RepeatMode.Reverse,
                        initialStartOffset = StartOffset(index * 180),
                    ),
                    label = "dot$index",
                )
                Box(Modifier.size(6.dp).clip(CircleShape).background(colors.blue.copy(alpha = dot)))
            }
        }

        // Indeterminate rail — the shimmer sweep doubles as the progress cue.
        Box(
            Modifier
                .fillMaxWidth()
                .height(4.dp)
                .clip(RoundedCornerShape(50))
                .background(colors.blue.copy(alpha = 0.18f))
                .shimmer(),
        )

        Spacer(Modifier.size(2.dp))

        // Skeletons in the exact order the real answer arrives in.
        SkeletonCard(height = 92.dp, base = skeleton)
        SkeletonCard(height = 68.dp, base = skeleton)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SkeletonCard(height = 148.dp, base = skeleton, modifier = Modifier.weight(1f))
            SkeletonCard(height = 148.dp, base = skeleton, modifier = Modifier.weight(1f))
        }
    }
}

/** One shimmering placeholder block used by [SearchLoadingState]. */
@Composable
private fun SkeletonCard(height: Dp, base: Color, modifier: Modifier = Modifier) {
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(14.dp))
            .background(base)
            .shimmer(),
    )
}

@Composable
private fun NlpComingSoon(query: String) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 32.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier.size(96.dp).clip(CircleShape).background(colors.blue.copy(alpha = 0.10f)),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Filled.AutoAwesome, null, tint = colors.blue, modifier = Modifier.size(44.dp)) }
        Spacer(Modifier.size(6.dp))
        Text("AI-Powered Search Coming Soon!", style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink, textAlign = TextAlign.Center)
        Text(
            "We're working on natural language understanding for queries like:",
            style = LokipsType.sans(14), color = colors.muted, textAlign = TextAlign.Center,
        )
        Text("\"$query\"", style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, textAlign = TextAlign.Center)
        Spacer(Modifier.size(4.dp))
        Text(
            "For now, try searching with specific tool names or keywords.",
            style = LokipsType.sans(13), color = colors.muted, textAlign = TextAlign.Center,
        )
    }
}

/**
 * Structured AI answer for a search — iOS-parity layout: "AI Insight" card,
 * "Guidance" card with numbered steps, then "Recommended tools" chips. The
 * category-grouped tool cards render below in the results grid.
 */
@Composable
private fun StructuredInsightBlock(insight: com.lokips.android.data.model.AiInsightMeta) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // AI Insight
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                .background(colors.blue.copy(alpha = 0.05f))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Filled.AutoAwesome, null, tint = colors.blue, modifier = Modifier.size(16.dp))
                Text("AI Insight", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
            }
            Text(insight.insight, style = LokipsType.sans(14), color = colors.ink)
        }

        // Guidance
        if (insight.guidance.isNotEmpty()) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Guidance", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
                insight.guidance.forEachIndexed { i, step ->
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${i + 1}.", style = LokipsType.sans(13, FontWeight.Bold), color = colors.blue)
                        Text(
                            buildAnnotatedString {
                                if (step.title.isNotEmpty()) {
                                    withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(step.title) }
                                    if (step.body.isNotEmpty()) append(": ")
                                }
                                append(step.body)
                            },
                            style = LokipsType.sans(13),
                            color = colors.ink,
                        )
                    }
                }
            }
        }

        // Recommended tools
        if (insight.recommendedTools.isNotEmpty()) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Recommended tools", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    insight.recommendedTools.forEach { name ->
                        Text(
                            name,
                            style = LokipsType.sans(12, FontWeight.SemiBold),
                            color = colors.blue,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(colors.blue.copy(alpha = 0.10f))
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        )
                    }
                }
            }
        }
    }
}

/** Google-AI-Overview-style expandable insight card (web `AIInsightCard`). */
/** Collapsed length of the AI-insight guidance text before "show more". */
private const val GUIDANCE_PREVIEW_CHARS = 50

@Composable
private fun AiInsightCard(title: String, content: String) {
    val colors = LokipsTheme.colors
    var expanded by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(colors.blue.copy(alpha = 0.06f))
            .border(1.dp, colors.blue.copy(alpha = 0.2f), RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.AutoAwesome, null, tint = colors.blue, modifier = Modifier.size(18.dp))
            Text("AI Overview", style = LokipsType.sans(13, FontWeight.Bold), color = colors.blue)
            Spacer(Modifier.weight(1f))
        }
        Text(title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
        // Collapsed guidance shows only a short preview; the arrow expands it.
        val hasMore = content.length > GUIDANCE_PREVIEW_CHARS
        Text(
            if (expanded || !hasMore) content else content.take(GUIDANCE_PREVIEW_CHARS) + "…",
            style = LokipsType.sans(14), color = colors.ink,
        )
        if (hasMore) {
            Row(
                modifier = Modifier.fillMaxWidth().clickable { expanded = !expanded },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(
                    if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                    contentDescription = if (expanded) "Show less" else "Show more",
                    tint = colors.blue,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
private fun GridHeading(title: String, count: Int) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(title, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
        Text("($count ${if (count == 1) "tool" else "tools"})", style = LokipsType.sans(14), color = colors.muted)
    }
}

@Composable
private fun ToolsGrid(
    tools: List<Tool>,
    isLoadingMore: Boolean,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
    onOpenTool: (String) -> Unit,
    onToggleLike: (Tool) -> Unit,
    onShare: (Tool) -> Unit,
) {
    val gridState = rememberLazyGridState()

    // Trigger the next page when the user scrolls within ~6 items of the end.
    // remember MUST be keyed on tools.size/hasMore: an un-keyed remember froze the
    // first page's values inside the lambda, and the edge-triggered LaunchedEffect
    // never re-fired once shouldLoadMore stayed true — so the grid loaded one page
    // and stuck at 50 tools. Keying both re-arms the trigger after every page.
    val shouldLoadMore by remember(tools.size, hasMore) {
        derivedStateOf {
            val last = gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: return@derivedStateOf false
            hasMore && last >= tools.size - 6
        }
    }
    LaunchedEffect(shouldLoadMore, tools.size) { if (shouldLoadMore) onLoadMore() }

    LazyVerticalGrid(
        state = gridState,
        columns = GridCells.Fixed(2),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 10.dp),
    ) {
        items(tools, key = { it.id }) { tool ->
            AIToolCard(
                tool = tool,
                onOpen = { onOpenTool(tool.id) },
                onToggleLike = { onToggleLike(tool) },
                onShare = { onShare(tool) },
            )
        }
        // Full-width loading footer spanning both columns while the next page loads.
        if (isLoadingMore) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Box(Modifier.fillMaxWidth().padding(16.dp), Alignment.Center) {
                    CircularProgressIndicator(color = LokipsTheme.colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                }
            }
        }
    }
}

@Composable
private fun ToolsTopBar(onOpenDrawer: () -> Unit, onPublish: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
        DrawerAvatar(
            size = 30.dp,
            modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() },
        )
        Text(
            "Web Network",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
        Icon(
            Icons.Filled.Add, "Publish a tool", tint = colors.blue,
            modifier = Modifier.align(Alignment.CenterEnd).size(24.dp).iconClickable { onPublish() },
        )
    }
}

@Composable
private fun SearchRow(
    submitted: Boolean,
    query: String,
    suggestions: List<String>,
    categories: List<String>,
    category: String,
    onQueryChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onSelectSuggestion: (String) -> Unit,
    onCategorySelect: (String) -> Unit,
    onOpenManage: () -> Unit,
    onVoice: () -> Unit,
    onAddMedia: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    var showFilterMenu by remember { mutableStateOf(false) }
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

    Column {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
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
                        // While typing the field wraps so the whole query stays visible;
                        // once submitted it collapses back to a single line.
                        singleLine = submitted,
                        maxLines = if (submitted) 1 else 4,
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                        cursorBrush = androidx.compose.ui.graphics.SolidColor(colors.blue),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { onSubmit() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (query.isNotEmpty()) {
                    Icon(
                        Icons.Filled.Cancel, "Clear", tint = colors.muted,
                        modifier = Modifier.size(18.dp).iconClickable { onQueryChange("") },
                    )
                }
                Icon(
                    Icons.Filled.Add, "Add media to search", tint = colors.ink,
                    modifier = Modifier.size(18.dp).iconClickable { onAddMedia() },
                )
                Icon(
                    Icons.Filled.Mic, "Voice search", tint = colors.ink,
                    modifier = Modifier.size(18.dp).iconClickable { onVoice() },
                )
            }

            Box {
                Icon(
                    Icons.Outlined.FilterList, "Filter", tint = if (category.isNotEmpty()) colors.blue else colors.muted,
                    modifier = Modifier.size(40.dp).iconClickable { showFilterMenu = true }.padding(9.dp),
                )
                DropdownMenu(expanded = showFilterMenu, onDismissRequest = { showFilterMenu = false }) {
                    // Non-clickable "Categories" header (web filter popup header).
                    Text(
                        "CATEGORIES",
                        style = LokipsType.sans(11, FontWeight.SemiBold), color = colors.muted,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                    HorizontalDivider(color = colors.border)
                    categories.forEach { c ->
                        val selected = (category.isEmpty() && c == "All") || category.equals(c, ignoreCase = true)
                        DropdownMenuItem(
                            text = { Text((if (selected) "✓ " else "") + c, color = if (selected) colors.blue else colors.ink) },
                            onClick = { showFilterMenu = false; onCategorySelect(if (c == "All") "" else c) },
                        )
                    }
                }
            }

            Box(
                modifier = Modifier.size(40.dp).clip(CircleShape).background(colors.blue).clickable { onOpenManage() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Settings, "Manage projects", tint = Color.White, modifier = Modifier.size(16.dp))
            }
        }

        // Autocomplete suggestions dropdown (web `showSuggestions`).
        if (suggestions.isNotEmpty() && query.isNotEmpty()) {
            Column(
                modifier = Modifier
                    .padding(horizontal = 16.dp)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(colors.background)
                    .border(1.dp, colors.border, RoundedCornerShape(14.dp)),
            ) {
                suggestions.forEachIndexed { i, s ->
                    if (i > 0) HorizontalDivider(color = colors.border)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectSuggestion(s) }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Outlined.Search, null, tint = colors.muted, modifier = Modifier.size(16.dp))
                        Text(boldMatch(s, query, colors.ink), style = LokipsType.sans(14), color = colors.ink)
                    }
                }
            }
        }
    }
}

/** Bold the matched substring of [suggestion] against [query] (web autocomplete). */
private fun boldMatch(suggestion: String, query: String, inkColor: Color): AnnotatedString {
    val idx = suggestion.lowercase().indexOf(query.lowercase())
    if (idx < 0) return AnnotatedString(suggestion)
    return buildAnnotatedString {
        append(suggestion.substring(0, idx))
        withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = inkColor)) {
            append(suggestion.substring(idx, idx + query.length))
        }
        append(suggestion.substring(idx + query.length))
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
                maxLines = 1,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (selected) colors.blue else colors.hover)
                    // Store the exact leaf value so tool.category equality holds.
                    .clickable { onSelect(if (c == "All") "" else c) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

/**
 * Web `AIToolCard` — seller header → aspect-video hero → name → 2-line tagline →
 * comment/like/impression bar. Elevated card, 2-up grid.
 *
 * Shared with Related Tools (tool detail) and Saved → Tools, which render the
 * card read-only and leave the like/share actions as no-ops.
 */
@Composable
internal fun AIToolCard(
    tool: Tool,
    onOpen: () -> Unit,
    onToggleLike: () -> Unit = {},
    onShare: () -> Unit = {},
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
        Row(
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 8.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            UserAvatar(tool.publisherName ?: tool.name, tool.publisherAvatar, size = 32.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                NameWithBadges(
                    text = tool.publisherName ?: "Unknown",
                    isVerified = tool.publisherIsVerified,
                    tier = tool.publisherPlan,
                    style = LokipsType.sans(11, FontWeight.SemiBold),
                    color = colors.ink,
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

        HeroImage(tool, Modifier.padding(horizontal = 8.dp).padding(bottom = 8.dp))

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
            // Views — real server counts. The card used to show saves here,
            // and views read zero everywhere because nothing recorded them.
            FooterStat(Icons.Outlined.Visibility, tool.views, colors.muted, Modifier)
            Spacer(Modifier.weight(1f))
            Icon(
                LokipsIcons.Share, "Share", tint = colors.muted,
                modifier = Modifier.size(15.dp).iconClickable { onShare() },
            )
        }
    }
}

@Composable
internal fun HeroImage(tool: Tool, modifier: Modifier = Modifier) {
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
            // Curated tools carry a square favicon-service logo (the PDF's original
            // og-image URLs were all dead) — Fit + padding centres it; user-uploaded
            // banners are real 16:9 images and keep Crop.
            val isLogo = tool.image!!.contains("s2/favicons")
            AsyncImage(
                model = tool.image,
                contentDescription = null,
                contentScale = if (isLogo) ContentScale.Fit else ContentScale.Crop,
                modifier = if (isLogo) Modifier.fillMaxSize().padding(28.dp) else Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
internal fun FooterStat(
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
    LaunchedEffect(active, phrases) {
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
                    kotlinx.coroutines.delay(60)
                } else {
                    kotlinx.coroutines.delay(2000)
                    deleting = true
                }
            } else {
                if (charIdx > 0) {
                    charIdx -= 1
                    text = phrase.substring(0, charIdx)
                    kotlinx.coroutines.delay(30)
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
    private val mediaRepository: MediaAnalysisRepository,
) : ViewModel() {

    /** Filter list: 'All' + TAAFT flat taxonomy + 'Other' (web `AI_CATEGORIES`). */
    val categories: List<String> = AI_CATEGORIES

    /** A file picked via the "+" upload sheet, not yet (or already) analyzed. */
    data class PickedMedia(val uri: Uri, val kind: PostMediaType, val name: String, val sizeBytes: Long)

    data class UiState(
        val tools: List<Tool> = emptyList(),
        val query: String = "",
        val category: String = "",
        val isLoading: Boolean = false,
        val isLoadingMore: Boolean = false,
        val searchSubmitted: Boolean = false,
        val isNLP: Boolean = false,
        val insightTitle: String? = null,
        val insightContent: String? = null,
        /** Structured category-aware insight (Insight → Guidance → Recommended → groups). */
        val aiInsight: com.lokips.android.data.model.AiInsightMeta? = null,
        val suggestions: List<String> = emptyList(),
        val allSuggestions: List<String> = emptyList(),
        /** Cursor for the next page; null once the full catalogue is loaded. */
        val nextCursor: String? = null,
        // ── Web Network media analysis (dev guide: video/image → Grok + insight) ──
        val media: PickedMedia? = null,
        val mediaBusy: Boolean = false,
        /** 0-100 while the file is uploading, null once analysis has started. */
        val uploadPct: Int? = null,
        val mediaResult: MediaAnalysisResult? = null,
        val mediaError: String? = null,
        val mediaLimitHit: Boolean = false,
    ) {
        val hasMore: Boolean get() = nextCursor != null
        /** True while the results area belongs to a media query, not a text one. */
        val mediaActive: Boolean get() = mediaBusy || mediaResult != null || mediaError != null
    }

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null
    private var loadMoreJob: Job? = null
    private val pageSize = 50

    init { load() }

    fun onQueryChange(rawValue: String) {
        // 100-word input limit — same contract as desktop; extra words are
        // dropped as typed/pasted. The backend truncates defensively too.
        val value = capWords(rawValue)
        _ui.update {
            it.copy(
                query = value,
                suggestions = autocomplete(value, it.allSuggestions),
                // Typing invalidates a submitted search; back to browse until re-submitted.
                searchSubmitted = if (value.isBlank()) false else it.searchSubmitted && it.query == value,
                isNLP = if (value.isBlank()) false else it.isNLP,
            )
        }
        if (value.isBlank()) {
            _ui.update { it.copy(searchSubmitted = false, isNLP = false, insightContent = null, aiInsight = null) }
            load()
        }
    }

    /** Enter / search-icon: a media query when a file is attached, text otherwise. */
    fun submitSearch() {
        if (_ui.value.media != null) {
            runMediaAnalysis()
            return
        }
        val q = _ui.value.query.trim()
        if (q.isEmpty()) return
        // Natural-language queries now go to the server like any other search —
        // the backend's relevance ranking (weighted FTS + websearch parser +
        // OR-recall fallback) handles them, so the old "coming soon" dead-end
        // is gone (isNLP stays false).
        _ui.update { it.copy(searchSubmitted = true, isNLP = false, suggestions = emptyList(), insightTitle = null, insightContent = null, aiInsight = null) }
        load()
    }

    // ── Web Network media analysis (dev guide §3, §5, §7-9) ────────────────────

    fun hasMediaConsent(): Boolean = mediaRepository.hasConsent()
    fun recordMediaConsent() = mediaRepository.recordConsent()

    /**
     * A file was picked via the upload sheet. Client-side validation first — an
     * oversized or wrong-format file never leaves the device. [onRejected] shows
     * the toast; kept out of state so the message doesn't linger after dismissal.
     */
    fun onMediaPicked(uri: Uri, kind: PostMediaType, onRejected: (String) -> Unit) {
        val problem = mediaRepository.validate(uri, kind)
        if (problem != null) {
            onRejected(problem)
            return
        }
        val media = PickedMedia(uri, kind, mediaRepository.displayName(uri), mediaRepository.fileSize(uri))
        _ui.update { it.copy(media = media, mediaResult = null, mediaError = null, mediaLimitHit = false) }
    }

    /** Attached media stays visible after the answer so it can be swapped or removed without leaving the results. */
    fun clearMedia() {
        _ui.update { it.copy(media = null, mediaBusy = false, uploadPct = null, mediaResult = null, mediaError = null, mediaLimitHit = false) }
    }

    fun runMediaAnalysis() {
        val media = _ui.value.media ?: return
        if (_ui.value.mediaBusy) return
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            _ui.update {
                it.copy(
                    mediaBusy = true, uploadPct = 0, mediaResult = null, mediaError = null, mediaLimitHit = false,
                    searchSubmitted = true,
                )
            }
            try {
                val uploaded = mediaRepository.uploadMedia(media.uri, media.kind) { pct -> _ui.update { s -> s.copy(uploadPct = pct) } }
                _ui.update { it.copy(uploadPct = null) }
                val result = mediaRepository.analyzeMedia(uploaded.mediaUrl, media.kind, _ui.value.query.trim())
                _ui.update { it.copy(mediaResult = result) }
            } catch (e: Throwable) {
                _ui.update { it.copy(mediaError = mediaRepository.mediaErrorMessage(e), mediaLimitHit = mediaRepository.isUsageLimitError(e)) }
            } finally {
                _ui.update { it.copy(mediaBusy = false, uploadPct = null) }
            }
        }
    }

    fun selectSuggestion(s: String) {
        _ui.update { it.copy(query = s, suggestions = emptyList()) }
        submitSearch()
    }

    private fun capWords(text: String, max: Int = 100): String {
        var count = 0
        val sb = StringBuilder()
        var i = 0
        while (i < text.length) {
            val ch = text[i]
            if (ch.isWhitespace()) { sb.append(ch); i++; continue }
            if (count >= max) break
            while (i < text.length && !text[i].isWhitespace()) { sb.append(text[i]); i++ }
            count++
        }
        return sb.toString()
    }

    fun setQueryAndSubmit(text: String) {
        _ui.update { it.copy(query = text, suggestions = emptyList()) }
        submitSearch()
    }

    fun onCategorySelect(category: String) {
        _ui.update { it.copy(category = category, searchSubmitted = false, isNLP = false, insightContent = null, aiInsight = null) }
        load()
    }

    fun load() {
        // A fresh load resets pagination — cancel any in-flight page fetch too.
        searchJob?.cancel()
        loadMoreJob?.cancel()
        searchJob = viewModelScope.launch {
            // A SUBMITTED SEARCH always shows the loading state, even when the
            // browse list is already populated. Otherwise the previous tools
            // stayed on screen while the AI insight took its 2-3 s — reading as
            // "tools appear early, insight later" (client 2026-07-29). Now the
            // whole surface waits and lands at once, like desktop.
            _ui.update { it.copy(isLoading = it.searchSubmitted || it.tools.isEmpty(), isLoadingMore = false) }
            val s = _ui.value
            val queryParam = if (s.searchSubmitted) s.query.takeIf { it.isNotBlank() } else null
            val result = runCatching {
                toolRepository.listPage(
                    query = queryParam,
                    category = s.category.takeIf { it.isNotEmpty() },
                    limit = pageSize,
                )
            }.getOrNull()
            _ui.update {
                val tools = result?.tools ?: it.tools
                val insight = if (s.searchSubmitted && result != null) {
                    // Prefer the server's LLM-written answer when the backend
                    // has the LLM layer enabled; else the rich local template.
                    result.answer?.let { a ->
                        (a.title ?: "Best matches for “${s.query.trim()}”") to a.content
                    } ?: buildSearchInsight(s.query.trim(), tools, result.correctedQuery)
                } else null
                it.copy(
                    tools = tools,
                    nextCursor = result?.nextCursor ?: it.nextCursor,
                    isLoading = false,
                    insightTitle = insight?.first ?: it.insightTitle,
                    insightContent = insight?.second ?: it.insightContent,
                    aiInsight = if (s.searchSubmitted && result != null) result.aiInsight else it.aiInsight,
                    allSuggestions = if (result != null) buildSuggestions(tools) else it.allSuggestions,
                )
            }
        }
    }

    /** Fetch and append the next page. No-op while a load is in flight or at the end. */
    fun loadMore() {
        val s = _ui.value
        if (s.isLoading || s.isLoadingMore || s.nextCursor == null || s.searchSubmitted) return
        loadMoreJob?.cancel()
        loadMoreJob = viewModelScope.launch {
            _ui.update { it.copy(isLoadingMore = true) }
            val cursor = _ui.value.nextCursor
            val queryParam = if (s.searchSubmitted) s.query.takeIf { it.isNotBlank() } else null
            val result = runCatching {
                toolRepository.listPage(
                    query = queryParam,
                    category = s.category.takeIf { it.isNotEmpty() },
                    limit = pageSize,
                    cursor = cursor,
                )
            }.getOrNull()
            _ui.update { st ->
                if (result == null) return@update st.copy(isLoadingMore = false)
                // Dedupe by id in case a tool shifted pages between requests.
                val existing = st.tools.mapTo(HashSet()) { it.id }
                val merged = st.tools + result.tools.filter { it.id !in existing }
                st.copy(
                    tools = merged,
                    nextCursor = result.nextCursor,
                    isLoadingMore = false,
                    allSuggestions = buildSuggestions(merged),
                )
            }
        }
    }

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

    // Fixed template + Lokips tool page link, not the tool's external website
    // (client spec 2026-08-14).
    fun shareText(tool: Tool): String = ShareLinks.toolMessage(tool.name, tool.tagline, tool.id)

    // ── search helpers (ported from web) ──────────────────────────────────────

    /** Web `isNaturalLanguageQuery` — heuristics for NLP-style prompts. */
    private fun isNaturalLanguageQuery(query: String): Boolean {
        val q = query.trim()
        val patterns = listOf(
            Regex("^(show|find|get|search|list|display|give|recommend|suggest)\\s+(me\\s+)?(some\\s+|all\\s+|the\\s+)?", RegexOption.IGNORE_CASE),
            Regex("^(what|which|where|how|can|do|does|is|are)\\s+", RegexOption.IGNORE_CASE),
            Regex("^(i\\s+(want|need|am\\s+looking\\s+for|would\\s+like))\\s+", RegexOption.IGNORE_CASE),
            Regex("\\s+(for|to|that|which|with)\\s+", RegexOption.IGNORE_CASE),
            Regex("\\?$"),
        )
        return patterns.any { it.containsMatchIn(q) }
    }

    /** Web `buildSuggestionsList` — tool names/categories/tags + common searches. */
    private fun buildSuggestions(tools: List<Tool>): List<String> {
        val set = linkedSetOf<String>()
        tools.forEach { t ->
            if (t.name.isNotBlank()) set.add(t.name)
            t.category?.takeIf { it.isNotBlank() }?.let { set.add(it) }
            t.tags.forEach { if (it.isNotBlank()) set.add(it) }
        }
        set.addAll(COMMON_SEARCHES)
        return set.toList()
    }

    /** Web `getAutocompleteSuggestions` — startsWith first, then contains, max 8. */
    private fun autocomplete(query: String, all: List<String>): List<String> {
        val lower = query.lowercase().trim()
        if (lower.isEmpty()) return emptyList()
        val startsWith = all.filter { it.lowercase().startsWith(lower) }
        val contains = all.filter { it.lowercase().contains(lower) && !it.lowercase().startsWith(lower) }
        return (startsWith + contains).take(8)
    }

    /**
     * The search "answer" shown above results — built from the actual result
     * data like an expert reply (web parity with `buildSearchInsight` in
     * src/lib/aiInsights.ts): top pick + why, comparisons, pricing, refine tip.
     * The server's LLM-written `searchMeta.answer` supersedes it when the
     * backend has the LLM layer enabled.
     */
    private fun shortTagline(tagline: String?, max: Int = 70): String {
        val t = (tagline ?: "").trim().trimEnd('.', ' ')
        if (t.isEmpty() || t.length <= max) return t
        val cut = t.take(max)
        val lastSpace = cut.lastIndexOf(' ')
        return (if (lastSpace > 40) cut.take(lastSpace) else cut) + "\u2026"
    }

    /** Lowercase the first char for mid-sentence mentions — but leave acronyms ("AI …") alone. */
    private fun lcFirst(s: String): String =
        if (s.length >= 2 && s[0].isUpperCase() && s[1].isLowerCase()) s[0].lowercaseChar() + s.substring(1) else s

    private fun priceTag(t: Tool): String =
        if (t.priceInr == 0) "free" else "\u20b9%,d".format(t.priceInr)

    private fun buildSearchInsight(query: String, tools: List<Tool>, correctedQuery: String?): Pair<String, String> {
        val q = query.trim()
        val lines = mutableListOf<String>()
        if (!correctedQuery.isNullOrBlank() && !correctedQuery.equals(q, ignoreCase = true)) {
            lines.add("Showing results for \u201c$correctedQuery\u201d (corrected from \u201c$q\u201d).")
        }

        // Empty state: be genuinely helpful, not a dead end.
        if (tools.isEmpty()) {
            lines.add(
                "I couldn't find a match for \u201c$q\u201d in the Lokips catalogue. That usually means the " +
                    "wording is more specific than the listings \u2014 tools here are described by what they do " +
                    "(\u201cimage generation\u201d, \u201cresume builder\u201d, \u201cgrammar checker\u201d) rather than " +
                    "by brand names or long phrases.",
            )
            lines.add(
                "Three things worth trying: search a broader term (\u201cimage\u201d instead of a product name), " +
                    "describe the goal in one or two words (\u201cwrite faster\u201d \u2192 \u201cwriting\u201d), or open " +
                    "the category filter and browse \u2014 the right tool is often filed under a name you haven't tried yet.",
            )
            lines.add(
                "And if it genuinely isn't here, you've found a gap in the catalogue \u2014 publishing your own " +
                    "tool on Lokips takes only a couple of minutes.",
            )
            return "No matches for \u201c$q\u201d" to lines.joinToString("\n\n")
        }

        val byLikes = tools.sortedByDescending { it.likes }
        val top = byLikes.first()
        val freeCount = tools.count { it.priceInr == 0 }
        val topCats = tools.mapNotNull { it.category?.trim()?.takeIf(String::isNotEmpty) }
            .groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.take(3)

        // Single result: a direct, complete answer.
        if (tools.size == 1) {
            val tag = shortTagline(top.tagline, 120)
            val likesPart =
                if (top.likes > 0) " and has ${top.likes} ${if (top.likes == 1) "like" else "likes"} from the community" else ""
            lines.add(
                "${top.name} is the match for \u201c$q\u201d" +
                    (if (tag.isNotEmpty()) " \u2014 ${lcFirst(tag)}" else "") +
                    ". It's ${priceTag(top)}$likesPart.",
            )
            lines.add(
                "Only one result usually means the query is quite specific. If this isn't quite it, try a broader " +
                    "term \u2014 e.g. just \u201c${q.split(Regex("\\s+")).first()}\u201d \u2014 or browse the " +
                    "${top.category ?: "same"} category for close neighbours.",
            )
            return "Best match for \u201c$q\u201d" to lines.joinToString("\n\n")
        }

        // Multiple results: opener, top pick + why, comparisons, pricing, refine tip.
        val catPhrase = when {
            topCats.size >= 2 -> ", mostly across ${topCats.joinToString(", ") { "${it.key} (${it.value})" }}"
            topCats.size == 1 -> " in ${topCats.first().key}"
            else -> ""
        }
        lines.add(
            "Good news \u2014 ${tools.size} tools on Lokips can help with \u201c$q\u201d$catPhrase. " +
                "Here's how I'd choose between them.",
        )

        val why =
            if (top.likes > 0) "it's the community favourite for this, with ${top.likes} ${if (top.likes == 1) "like" else "likes"}"
            else "it's the closest match to what you asked for"
        val topTag = shortTagline(top.tagline, 90)
        lines.add(
            "Start with ${top.name} \u2014 $why" +
                (if (topTag.isNotEmpty()) ". $topTag" else "") +
                ". It's ${priceTag(top)}.",
        )

        val alts = byLikes.drop(1).take(3)
        if (alts.isNotEmpty()) {
            val altClauses = alts.joinToString("; ") { t ->
                val tag = shortTagline(t.tagline, 55)
                t.name + if (tag.isNotEmpty()) " (${lcFirst(tag)})" else ""
            }
            lines.add(
                "Worth comparing before you commit: $altClauses. Open two or three side by side \u2014 " +
                    "the taglines and screenshots make the differences obvious in under a minute.",
            )
        }

        if (freeCount == tools.size) {
            lines.add("Every result here is free to use, so you can try a few without spending anything.")
        } else if (freeCount > 0) {
            lines.add(
                "$freeCount of the ${tools.size} are free \u2014 starting with a free one is the fastest way to " +
                    "check this category actually solves your problem before paying for a premium option.",
            )
        }

        val biggestCat = topCats.firstOrNull()?.key
        val catSuffix = if (biggestCat != null) " \u2014 $biggestCat is the biggest group in these results" else ""
        val canSuggestFree = !q.contains(Regex("\\bfree\\b", RegexOption.IGNORE_CASE)) &&
            freeCount in 1 until tools.size
        lines.add(
            if (canSuggestFree) {
                "Not quite what you meant? Try \u201cfree $q\u201d to see only free options, or use the " +
                    "category filter$catSuffix."
            } else {
                "Not quite what you meant? Add a word about your goal to narrow things down, or use the " +
                    "category filter$catSuffix."
            },
        )

        return "Best matches for \u201c$q\u201d" to lines.joinToString("\n\n")
    }

    companion object {
        private val COMMON_SEARCHES = listOf(
            "Text to Speech", "Speech to Text", "Image Generation", "Image Editing", "Video Editing",
            "Code Generation", "Chatbot", "Translation", "NLP", "Computer Vision", "Data Analysis",
            "Machine Learning", "Deep Learning", "Voice Clone", "Remove Background", "Logo Design",
            "Resume Builder", "Email Writer", "SEO Tools", "PDF Tools", "Presentation Maker",
            "Music Generation", "Face Detection", "Object Detection", "Summarizer", "Grammar Checker",
            "Web Scraper", "API Builder", "Database Tools", "Security Scanner", "3D Modeling",
            "Game Development", "Mobile App Builder", "Automation", "Blockchain Tools", "Cloud Computing",
            "DevOps", "UI/UX Design", "Graphic Design", "Audio Editor", "Subtitle Generator", "OCR Scanner",
            "AI Assistant", "Fine Tuning", "Model Training", "Vector Database", "Knowledge Base",
            "Document Processing", "Spreadsheet AI",
        )
    }
}
