package com.lokips.android.ui.feature.search

import com.lokips.android.ui.components.iconClickable
import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.TrendingUp
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.HeroCard
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.SearchNewsResponse
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.TrendingTopic
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.SearchRepository
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The Search page's browse tabs, before a query — web `SearchPage` (Blank 65). */
enum class SearchTab(val label: String) {
    TRENDING("Trending"),
    NEWS("News"),
    CLIPS("Clips"),
}

/**
 * The Search section — matches the desktop `src/pages/SearchPage.tsx`: a rounded
 * pill search bar, then three tabs (Trending | News | Clips, default Trending).
 * Trending is the admin-curated hero card + "Rising in India", the ranked list
 * with categories, from `GET trending` (tap → hashtag results); News is the
 * curated cards from `GET news` above `GET posts/news` as standard post cards
 * (cards: `HeroCards.kt`); Clips is an
 * Instagram-style grid of clips from the Clips stream — a new set every time
 * the tab is opened and every time this page comes back into view. Typing
 * shows live suggestions; submitting shows Posts | People | Tools | Clips
 * results. Section → hamburger top bar; the voice-search mic is kept.
 */
@Composable
fun SearchScreen(
    /**
     * Set = open straight into submitted RESULTS for this query. Hashtag taps
     * pass `#tag` so they land on the same results a typed search gives
     * (client 2026-08-10).
     */
    initialQuery: String? = null,
    onOpenDrawer: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenTool: (String) -> Unit = {},
    /** A clip tile: open the Clips player on that post. */
    onOpenClip: (String) -> Unit = {},
    /** The bottom bar's Search tapped while this screen is current. */
    reselect: Flow<Unit>? = null,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val feedStore = LocalFeedStore.current
    val handles = remember { SearchHandles() }
    val keyboard = LocalSoftwareKeyboardController.current

    // Handoff 27 Oct 2026, item 12, A3: on results (or mid-typing) → back to the
    // Search home; on the home scrolled down → to the top; already at the top →
    // focus the field with the keyboard up.
    LaunchedEffect(reselect) {
        reselect?.collect {
            val s = viewModel.ui.value
            if (s.searchSubmitted || s.query.isNotEmpty()) { viewModel.clearQuery(); return@collect }
            val atTop = when (s.tab) {
                SearchTab.TRENDING -> handles.trending.isAtTop()
                SearchTab.NEWS -> handles.news.isAtTop()
                SearchTab.CLIPS -> handles.clips.firstVisibleItemIndex == 0 && handles.clips.firstVisibleItemScrollOffset == 0
            }
            if (!atTop) when (s.tab) {
                SearchTab.TRENDING -> handles.trending.animateScrollToItem(0)
                SearchTab.NEWS -> handles.news.animateScrollToItem(0)
                SearchTab.CLIPS -> handles.clips.animateScrollToItem(0)
            } else {
                runCatching { handles.field.requestFocus() }
                keyboard?.show()
            }
        }
    }

    // Seed + submit once per incoming query, so re-tapping the same hashtag from
    // within results still re-runs it (a new nav entry = a new composition).
    LaunchedEffect(initialQuery) {
        if (!initialQuery.isNullOrBlank()) {
            viewModel.onQueryChange(initialQuery)
            viewModel.submitSearch()
        }
    }

    // Back on this page — from a clip, another screen or the background: the
    // Clips grid deals a new set (the first start is the page opening).
    LifecycleStartEffect(viewModel) {
        viewModel.onScreenStarted()
        onStopOrDispose { }
    }

    val voiceLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                ?.takeIf { it.isNotBlank() }
            if (spoken != null) viewModel.onQueryChange(spoken)
        }
    }

    SearchContent(
        ui = ui,
        onOpenDrawer = onOpenDrawer,
        onQueryChange = { viewModel.onQueryChange(it) },
        onSubmit = { viewModel.submitSearch() },
        onExitResults = { viewModel.exitResults() },
        onSelectResultTab = { viewModel.selectResultTab(it) },
        onSelectPostSort = { viewModel.selectPostSort(it) },
        onLoadPosts = { viewModel.loadPosts(it) },
        onToggleToolLike = { viewModel.toggleToolLike(it) },
        onClear = { viewModel.clearQuery() },
        onVoice = { voiceLauncher.launch(voiceIntent()) },
        onSelectTab = { viewModel.selectTab(it) },
        onLoadMoreNews = { viewModel.loadMoreNews() },
        onRetryClips = { viewModel.loadClips() },
        onRetryResultClips = { viewModel.loadResultClips() },
        onToggleFollow = { viewModel.toggleFollow(it) },
        onOpenPost = onOpenPost,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenTool = onOpenTool,
        onOpenClip = onOpenClip,
        cachePosts = { feedStore.cache(it) },
        handles = handles,
    )
}

/** The browse lists' scroll positions and the field's focus, hoisted so the bar's Search tap can reach them. */
@Stable
internal class SearchHandles {
    val trending = LazyListState()
    val news = LazyListState()
    val clips = LazyGridState()
    val field = FocusRequester()
}

private fun LazyListState.isAtTop() = firstVisibleItemIndex == 0 && firstVisibleItemScrollOffset == 0

/**
 * Stateless body of [SearchScreen] — takes the resolved [SearchViewModel.UiState]
 * plus callbacks so it can be previewed/screenshot-tested without a Hilt host.
 */
@Composable
internal fun SearchContent(
    ui: SearchViewModel.UiState,
    onOpenDrawer: () -> Unit = {},
    onQueryChange: (String) -> Unit = {},
    onSubmit: () -> Unit = {},
    onExitResults: () -> Unit = {},
    onSelectResultTab: (ResultTab) -> Unit = {},
    onSelectPostSort: (PostSort) -> Unit = {},
    onLoadPosts: (PostSort) -> Unit = {},
    onToggleToolLike: (com.lokips.android.data.model.Tool) -> Unit = {},
    onOpenTool: (String) -> Unit = {},
    onClear: () -> Unit = {},
    onVoice: () -> Unit = {},
    onSelectTab: (SearchTab) -> Unit = {},
    onLoadMoreNews: () -> Unit = {},
    onRetryClips: () -> Unit = {},
    onRetryResultClips: () -> Unit = {},
    onToggleFollow: (String) -> Unit = {},
    onOpenPost: (String) -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenHashtag: (String) -> Unit = {},
    onOpenClip: (String) -> Unit = {},
    cachePosts: (List<Post>) -> Unit = {},
    handles: SearchHandles = remember { SearchHandles() },
) {
    val colors = LokipsTheme.colors

    // System back must step OUT of the search (results → browse → previous
    // screen), never quit the app — the reported bug was back/X closing Lokips.
    androidx.activity.compose.BackHandler(enabled = ui.searchSubmitted || ui.query.isNotEmpty()) {
        if (ui.searchSubmitted) onExitResults() else onClear()
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        SearchTopBar(onOpenDrawer)
        SearchField(
            query = ui.query,
            isSearching = ui.suggestLoading,
            onQueryChange = onQueryChange,
            onSubmit = onSubmit,
            onClear = onClear,
            onVoice = onVoice,
            focus = handles.field,
        )

        // ── RESULTS mode: Posts / People / Tools / Clips ────────────────────
        // The browse tabs (Trending / News / Clips) stay browse-only; a
        // submitted search shows its own sectioned results (desktop parity).
        if (ui.searchSubmitted) {
            SearchResultsSection(
                ui = ui,
                onSelectResultTab = onSelectResultTab,
                onSelectPostSort = onSelectPostSort,
                onLoadPosts = onLoadPosts,
                onOpenPost = onOpenPost,
                onOpenProfile = onOpenProfile,
                onOpenHashtag = onOpenHashtag,
                onOpenTool = onOpenTool,
                onOpenClip = onOpenClip,
                onRetryClips = onRetryResultClips,
                onToggleToolLike = onToggleToolLike,
                onToggleFollow = onToggleFollow,
                cachePosts = cachePosts,
            )
            return
        }

        // ── Live autocomplete (desktop parity) ──────────────────────────────
        // While typing (before submitting), show matching hashtags and people
        // straight under the field instead of the browse tabs. Android had no
        // autocomplete at all (client 2026-07-29, issue 6).
        if (ui.query.isNotBlank()) {
            SearchSuggestions(
                query = ui.query,
                suggestions = ui.suggestions,
                loading = ui.suggestLoading,
                onOpenProfile = onOpenProfile,
                onOpenHashtag = onOpenHashtag,
                onSubmit = onSubmit,
            )
            return
        }

        TabBar(selected = ui.tab, onSelect = onSelectTab)
        HorizontalDivider(thickness = 1.dp, color = colors.hairline)

        when (ui.tab) {
            SearchTab.TRENDING -> TrendingTab(
                hero = ui.trendingHero,
                topics = ui.topics,
                isLoading = ui.topicsLoading,
                onOpenHashtag = onOpenHashtag,
                listState = handles.trending,
            )

            SearchTab.NEWS -> NewsTab(
                cards = ui.newsCards,
                posts = ui.filteredNews,
                isLoading = ui.newsLoading,
                isLoadingMore = ui.newsLoadingMore,
                hasMore = ui.newsCursor != null,
                onLoadMore = onLoadMoreNews,
                onOpenPost = onOpenPost,
                onOpenProfile = onOpenProfile,
                onOpenHashtag = onOpenHashtag,
                cachePosts = cachePosts,
                listState = handles.news,
            )

            SearchTab.CLIPS -> ClipsTab(
                clips = ui.clips,
                isLoading = ui.clipsLoading,
                failed = ui.clipsFailed,
                onOpenClip = onOpenClip,
                onRetry = onRetryClips,
                cachePosts = cachePosts,
                gridState = handles.clips,
            )
        }
    }
}

/**
 * Live autocomplete dropdown — the mobile twin of the desktop search page's
 * "Search results for …" panel. Hashtags first, then people, then a row that
 * runs the full search. Debounced 300 ms in the ViewModel.
 */
@Composable
private fun SearchSuggestions(
    query: String,
    suggestions: SearchResults?,
    loading: Boolean,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onSubmit: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val hashtags = buildList {
        suggestions?.hashtag?.let { add(it.removePrefix("#")) }
        // Hashtags embedded in matching posts make useful secondary suggestions.
        suggestions?.posts.orEmpty()
            .flatMap { it.hashtags }
            .filter { it.contains(query.removePrefix("#"), ignoreCase = true) }
            .forEach { add(it.removePrefix("#")) }
    }.distinct().take(4)
    val people = suggestions?.users.orEmpty().take(6)

    LazyColumn(Modifier.fillMaxSize()) {
        item {
            Text(
                "Search results for \"${query.trim()}\"",
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = colors.muted,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
            )
            HorizontalDivider(color = colors.border)
        }

        if (hashtags.isNotEmpty()) {
            item {
                Text(
                    "Hashtags",
                    style = LokipsType.sans(12, FontWeight.SemiBold),
                    color = colors.muted,
                    modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp),
                )
            }
            items(hashtags, key = { "tag-$it" }) { tag ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { onOpenHashtag(tag) }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.AutoMirrored.Filled.TrendingUp, null, tint = colors.muted, modifier = Modifier.size(18.dp))
                    Text("#$tag", style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                }
            }
        }

        if (people.isNotEmpty()) {
            item {
                Text(
                    "People",
                    style = LokipsType.sans(12, FontWeight.SemiBold),
                    color = colors.muted,
                    modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp),
                )
            }
            items(people, key = { "user-${it.id}" }) { u ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { onOpenProfile(u.username) }
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    UserAvatar(name = u.name, imageUrl = u.avatar, size = 38.dp)
                    Column(Modifier.weight(1f)) {
                        NameWithBadges(u.name, u.isVerified, u.subscriptionTier, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                        Text("@${u.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                        if (u.bio.isNotBlank()) {
                            Text(u.bio, style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
                        }
                    }
                }
            }
        }

        if (loading && hashtags.isEmpty() && people.isEmpty()) {
            item {
                Box(Modifier.fillMaxWidth().padding(28.dp), Alignment.Center) {
                    CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(22.dp))
                }
            }
        }

        // Always offer the full search, exactly like pressing enter.
        item {
            HorizontalDivider(color = colors.border)
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable { onSubmit() }
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Filled.Search, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                Text(
                    "Search for \"${query.trim()}\"",
                    style = LokipsType.sans(14, FontWeight.SemiBold),
                    color = colors.blue,
                )
            }
        }
    }
}

/** Sectioned results of a submitted search — Posts / People / Tools / Clips. */
@Composable
private fun SearchResultsSection(
    ui: SearchViewModel.UiState,
    onSelectResultTab: (ResultTab) -> Unit,
    onSelectPostSort: (PostSort) -> Unit,
    onLoadPosts: (PostSort) -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenTool: (String) -> Unit,
    onOpenClip: (String) -> Unit,
    onRetryClips: () -> Unit,
    onToggleToolLike: (com.lokips.android.data.model.Tool) -> Unit,
    onToggleFollow: (String) -> Unit,
    cachePosts: (List<Post>) -> Unit,
) {
    val colors = LokipsTheme.colors

    // Result tab pills.
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ResultTab.entries.forEach { tab ->
            val selected = tab == ui.resultTab
            Text(
                tab.label,
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = if (selected) Color.White else colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (selected) colors.blue else colors.hover)
                    .clickable { onSelectResultTab(tab) }
                    .padding(horizontal = 14.dp, vertical = 7.dp),
            )
        }
    }
    HorizontalDivider(color = colors.border)

    // Clips come from their own call (`type=clips`), so they don't wait on the rest.
    if (ui.resultTab == ResultTab.CLIPS) {
        val clips = ui.resultClips.orEmpty()
        LaunchedEffect(clips) { if (clips.isNotEmpty()) cachePosts(clips) }
        when {
            (ui.resultClipsLoading || ui.resultClips == null) && clips.isEmpty() ->
                Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                    CircularProgressIndicator(color = colors.blue)
                }
            ui.resultClipsFailed && clips.isEmpty() -> ClipsFailed(onRetryClips)
            clips.isEmpty() -> ResultsEmpty("No clips found for \"${ui.submittedQuery}\"")
            else -> ClipGrid(clips = clips, onOpenClip = onOpenClip)
        }
        return
    }

    if (ui.resultsLoading) {
        Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
            CircularProgressIndicator(color = colors.blue)
        }
        return
    }
    val results = ui.results
    if (results == null) {
        Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
            Text("Search failed. Check your connection and try again.", style = LokipsType.sans(14), color = colors.muted)
        }
        return
    }

    when (ui.resultTab) {
        ResultTab.POSTS -> {
            // The server sorts and pages each choice (`GET /search?sort=&offset=`); nothing is re-ordered here.
            val page = ui.sortedPosts[ui.postSort] ?: SortedPosts()
            val posts = page.posts
            LaunchedEffect(ui.submittedQuery, ui.postSort) { onLoadPosts(ui.postSort) }
            LaunchedEffect(posts) { if (posts.isNotEmpty()) cachePosts(posts) }
            // One scroll position per choice, per query; saveable so back from a post returns to it.
            val latestList = rememberSaveable(ui.submittedQuery, saver = LazyListState.Saver) { LazyListState() }
            val topList = rememberSaveable(ui.submittedQuery, saver = LazyListState.Saver) { LazyListState() }
            Column(Modifier.fillMaxSize()) {
                // Latest / Top toggle (desktop parity).
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp).selectableGroup(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PostSort.entries.forEach { sort ->
                        val selected = sort == ui.postSort
                        Text(
                            sort.label,
                            style = LokipsType.sans(13, FontWeight.SemiBold),
                            color = if (selected) colors.blue else colors.muted,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .border(1.dp, if (selected) colors.blue else colors.border, RoundedCornerShape(50))
                                .selectable(selected = selected, role = Role.Tab) { onSelectPostSort(sort) }
                                .padding(horizontal = 14.dp, vertical = 5.dp),
                        )
                    }
                }
                if (posts.isEmpty() && (page.loading || !page.done && !page.failed)) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                } else if (posts.isEmpty() && page.failed) {
                    ResultsEmpty("Couldn't load posts. Check your connection and try again.")
                } else if (posts.isEmpty()) {
                    ResultsEmpty("No posts found for \"${ui.query.trim()}\"")
                } else {
                    val listState = if (ui.postSort == PostSort.LATEST) latestList else topList
                    // Near the end: ask for the next page of this sort.
                    val nearEnd by remember(listState, posts.size) {
                        androidx.compose.runtime.derivedStateOf {
                            (listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= posts.size - 4
                        }
                    }
                    LaunchedEffect(nearEnd, posts.size) { if (nearEnd) onLoadPosts(ui.postSort) }
                    LazyColumn(Modifier.fillMaxSize(), state = listState) {
                        items(posts, key = { it.id }) { post ->
                            PostCardView(post, onOpenDetail = { onOpenPost(it.id) }, onOpenProfile = onOpenProfile, onOpenHashtag = onOpenHashtag)
                            HorizontalDivider(color = colors.border)
                        }
                    }
                }
            }
        }

        ResultTab.TOOLS -> {
            // FULL tool cards, exactly like the Web Network grid — not names.
            val tools = results.tools ?: emptyList()
            if (tools.isEmpty()) {
                ResultsEmpty("No tools found for \"${ui.query.trim()}\"")
            } else {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    modifier = Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(12.dp),
                ) {
                    gridItems(tools, key = { it.id }) { tool ->
                        com.lokips.android.ui.feature.tools.AIToolCard(
                            tool = tool,
                            onOpen = { onOpenTool(tool.id) },
                            onToggleLike = { onToggleToolLike(tool) },
                            onShare = {},
                        )
                    }
                }
            }
        }

        ResultTab.PEOPLE -> {
            val users = results.users ?: emptyList()
            if (users.isEmpty()) {
                ResultsEmpty("No people found for \"${ui.query.trim()}\"")
            } else {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(users, key = { it.id }) { user ->
                        UserRow(
                            user = user,
                            isFollowing = ui.followState[user.id] ?: false,
                            onToggleFollow = onToggleFollow,
                            onOpenProfile = onOpenProfile,
                        )
                    }
                }
            }
        }

        // Rendered above, ahead of the shared loading / failed states.
        ResultTab.CLIPS -> Unit
    }
}

@Composable
private fun ResultsEmpty(message: String) {
    Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
        Text(message, style = LokipsType.sans(14), color = LokipsTheme.colors.muted)
    }
}

@Composable
private fun SearchTopBar(onOpenDrawer: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .padding(horizontal = 12.dp),
    ) {
        Icon(
            Icons.Filled.Menu, "Open navigation", tint = colors.ink,
            modifier = Modifier.align(Alignment.CenterStart).size(26.dp).iconClickable { onOpenDrawer() },
        )
        Text(
            "Search",
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            modifier = Modifier.align(Alignment.Center),
        )
    }
}

/**
 * Rounded pill search field with a leading search icon (spinner while a search
 * is in flight) and a trailing mic/clear — visual mirror of the web page's bar.
 */
@Composable
private fun SearchField(
    query: String,
    isSearching: Boolean,
    onQueryChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onClear: () -> Unit,
    onVoice: () -> Unit,
    focus: FocusRequester = remember { FocusRequester() },
) {
    val colors = LokipsTheme.colors
    // The FrostGlass mock's bar (HeroCards.kt): 40dp pill, 18dp icon, 15sp placeholder.
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp)
            .height(40.dp)
            .clip(LokipsShapes.pill)
            .background(colors.hover)
            .padding(start = 16.dp, end = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (isSearching) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) {
                Text("Search people, topics, AI tools", style = LokipsType.sans(15), color = colors.muted, maxLines = 1)
            }
            BasicTextField(
                value = query,
                onValueChange = onQueryChange,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 15.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { onSubmit() }),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
            )
        }
        if (query.isEmpty()) {
            Icon(
                Icons.Filled.Mic, "Voice search", tint = colors.muted,
                modifier = Modifier.size(20.dp).iconClickable { onVoice() },
            )
        } else {
            Icon(
                Icons.Filled.Cancel, "Clear", tint = colors.muted,
                modifier = Modifier.size(20.dp).iconClickable { onClear() },
            )
        }
    }
}

/** Trending | News | Clips — the FrostGlass mock's tabs: equal thirds, bold ink when selected, a fixed 60dp underline. */
@Composable
private fun TabBar(selected: SearchTab, onSelect: (SearchTab) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().height(48.dp)) {
        SearchTab.entries.forEach { tab ->
            val isSelected = selected == tab
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxSize()
                    .clickable(remember { MutableInteractionSource() }, null) { onSelect(tab) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    tab.label,
                    style = LokipsType.sans(17, if (isSelected) FontWeight.Bold else FontWeight.SemiBold),
                    color = if (isSelected) colors.ink else colors.muted,
                )
                if (isSelected) {
                    Box(
                        Modifier
                            .align(Alignment.BottomCenter)
                            .size(width = 60.dp, height = 3.dp)
                            .background(colors.blue, LokipsShapes.pill),
                    )
                }
            }
        }
    }
}

// ─────────────────────────────── TRENDING ───────────────────────────────

/** The curated hero card (if one is live), then "Rising in India" — `GET /trending`. */
@Composable
private fun TrendingTab(
    hero: HeroCard?,
    topics: List<TrendingTopic>,
    isLoading: Boolean,
    onOpenHashtag: (String) -> Unit,
    listState: LazyListState = rememberLazyListState(),
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    when {
        isLoading && topics.isEmpty() && hero == null ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        topics.isEmpty() && hero == null ->
            Column(
                Modifier.fillMaxWidth().padding(vertical = 48.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("No trending topics currently", style = LokipsType.sans(15), color = colors.muted)
                Text("Trending topics appear as people post", style = LokipsType.sans(12), color = colors.muted)
            }

        else -> LazyColumn(Modifier.fillMaxSize(), state = listState) {
            if (hero != null) {
                item(key = "card-hero") { HeroBand(listOf(hero)) { openHeroCard(context, it, onOpenHashtag) } }
            }
            if (topics.isNotEmpty()) item(key = "header-rising") { SearchSectionHeader("Rising in India") }
            items(topics.size, key = { "tag-${topics[it].tag}" }) { index ->
                val topic = topics[index]
                TrendRow(rank = index + 1, topic = topic) { onOpenHashtag(topic.tag.removePrefix("#")) }
            }
        }
    }
}

// ─────────────────────────────── NEWS ───────────────────────────────

/**
 * The curated cards from `GET /news` (hero cards, then "More stories" rows),
 * then the `posts/news` user-post feed, unchanged.
 */
@Composable
private fun NewsTab(
    cards: SearchNewsResponse,
    posts: List<Post>,
    isLoading: Boolean,
    isLoadingMore: Boolean,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    cachePosts: (List<Post>) -> Unit,
    listState: LazyListState = rememberLazyListState(),
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val hasCards = cards.heroes.isNotEmpty() || cards.features.isNotEmpty()
    LaunchedEffect(posts) { if (posts.isNotEmpty()) cachePosts(posts) }

    when {
        isLoading && posts.isEmpty() && !hasCards ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        posts.isEmpty() && !hasCards ->
            Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), Alignment.Center) {
                Text(
                    "No news right now",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
            }

        else -> LazyColumn(Modifier.fillMaxSize(), state = listState) {
            if (cards.heroes.isNotEmpty()) {
                item(key = "card-heroes") { HeroBand(cards.heroes) { openHeroCard(context, it, onOpenHashtag) } }
            }
            if (cards.features.isNotEmpty()) {
                item(key = "header-more") { SearchSectionHeader("More stories") }
                items(cards.features, key = { "feature-${it.id}" }) { card ->
                    FeatureRow(card) { openHeroCard(context, card, onOpenHashtag) }
                }
            }
            if (isLoading && posts.isEmpty()) {
                item(key = "news-loading") {
                    Box(Modifier.fillMaxWidth().padding(24.dp), Alignment.Center) {
                        CircularProgressIndicator(color = colors.blue)
                    }
                }
            }
            items(posts, key = { it.id }) { post ->
                PostCardView(
                    post = post,
                    onOpenDetail = { onOpenPost(it.id) },
                    onOpenProfile = onOpenProfile,
                    onOpenHashtag = onOpenHashtag,
                )
            }
            if (hasMore) {
                item(key = "news-load-more") {
                    // Cursor paging: reaching the sentinel loads the next page.
                    LaunchedEffect(Unit) { onLoadMore() }
                    Box(Modifier.fillMaxWidth().padding(16.dp), Alignment.Center) {
                        if (isLoadingMore) {
                            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                        }
                    }
                }
            }
        }
    }
}

// ─────────────────────────────── CLIPS ───────────────────────────────

/** The browse Clips tab: a 3-column grid of clips, or its loading / empty / failed state. */
@Composable
private fun ClipsTab(
    clips: List<Post>,
    isLoading: Boolean,
    failed: Boolean,
    onOpenClip: (String) -> Unit,
    onRetry: () -> Unit,
    cachePosts: (List<Post>) -> Unit,
    gridState: LazyGridState = rememberLazyGridState(),
) {
    val colors = LokipsTheme.colors
    // The player looks the tapped clip up in the shared store before fetching it.
    LaunchedEffect(clips) { if (clips.isNotEmpty()) cachePosts(clips) }
    when {
        isLoading && clips.isEmpty() ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        failed && clips.isEmpty() -> ClipsFailed(onRetry)

        clips.isEmpty() ->
            Column(
                Modifier.fillMaxWidth().padding(vertical = 48.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("No clips yet", style = LokipsType.sans(15), color = colors.muted)
                Text("Videos people post show up here as clips", style = LokipsType.sans(12), color = colors.muted)
            }

        else -> ClipGrid(clips = clips, onOpenClip = onOpenClip, state = gridState)
    }
}

@Composable
private fun ClipsFailed(onRetry: () -> Unit) {
    val colors = LokipsTheme.colors
    Column(
        Modifier.fillMaxWidth().padding(vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Couldn't load clips", style = LokipsType.sans(15), color = colors.muted)
        Text(
            "Try again",
            style = LokipsType.sans(14, FontWeight.SemiBold),
            color = colors.blue,
            modifier = Modifier
                .clip(LokipsShapes.pill)
                .border(1.dp, colors.blue, LokipsShapes.pill)
                .clickable { onRetry() }
                .padding(horizontal = 16.dp, vertical = 7.dp),
        )
    }
}

// ─────────────────────────── PEOPLE (results) ───────────────────────────

@Composable
private fun UserRow(
    user: User,
    isFollowing: Boolean,
    onToggleFollow: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable { onOpenProfile(user.username) }
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(user.name, user.avatar, size = 42.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                NameWithBadges(user.name, user.isVerified, user.subscriptionTier, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                Text("@${user.username}", style = LokipsType.sans(13), color = colors.muted)
                if (user.bio.isNotEmpty()) {
                    Text(user.bio, style = LokipsType.sans(13), color = colors.muted, maxLines = 2)
                }
                Text("${CompactNumber.format(user.followers)} followers", style = LokipsType.sans(12), color = colors.muted)
            }
            FollowButton(isFollowing = isFollowing, onClick = { onToggleFollow(user.id) })
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

/** Compact Follow/Following toggle — port of web's rounded-full pill button. */
@Composable
private fun FollowButton(isFollowing: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .clip(LokipsShapes.pill)
            .background(if (isFollowing) Color.Transparent else colors.blue)
            .let { if (isFollowing) it.border(1.dp, colors.border, LokipsShapes.pill) else it }
            .clickable(remember { MutableInteractionSource() }, null) { onClick() }
            .padding(horizontal = 16.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            if (isFollowing) "Following" else "Follow",
            style = LokipsType.sans(13, FontWeight.SemiBold),
            color = if (isFollowing) colors.ink else colors.onBrand,
        )
    }
}

private fun voiceIntent(): Intent =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_PROMPT, "Search Lokips")
    }

/** Tabs of the submitted-search results view (web `SearchResultsPage`, Blank 65). */
enum class ResultTab(val label: String) { POSTS("Posts"), PEOPLE("People"), TOOLS("Tools"), CLIPS("Clips") }

/** Sort for the Posts results, Latest first and the default (handoff 27 Oct 2026, item 11; iOS `PostSortOption`). */
enum class PostSort(val label: String, val wire: String) { LATEST("Latest", "latest"), TOP("Top", "top") }

/** One sort's server-paged Posts results. `done` once a page came back short. */
data class SortedPosts(
    val posts: List<Post> = emptyList(),
    val loading: Boolean = false,
    val done: Boolean = false,
    val failed: Boolean = false,
)

@HiltViewModel
class SearchViewModel @Inject constructor(
    private val searchRepository: SearchRepository,
    private val postRepository: PostRepository,
    private val followRepository: FollowRepository,
    private val toolRepository: com.lokips.android.data.repository.ToolRepository,
    private val searchCache: com.lokips.android.store.SearchCache,
    private val profileCache: com.lokips.android.store.ProfileCache,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val tab: SearchTab = SearchTab.TRENDING,
        // Trending — the admin-curated hero (null = none live) over the ranked list
        val trendingHero: HeroCard? = null,
        val topics: List<TrendingTopic> = emptyList(),
        val topicsLoading: Boolean = false,
        // News — the curated cards (`GET /news`) above the cursor-paged posts
        val newsCards: SearchNewsResponse = SearchNewsResponse(),
        val news: List<Post> = emptyList(),
        val newsCursor: String? = null,
        val newsLoading: Boolean = false,
        val newsLoadingMore: Boolean = false,
        // Clips — one grid's worth from the Clips stream, dealt anew on every visit.
        val clips: List<Post> = emptyList(),
        val clipsLoading: Boolean = false,
        val clipsFailed: Boolean = false,
        /** Per-user follow state for the results' People tab, keyed by user id (default = not following). */
        val followState: Map<String, Boolean> = emptyMap(),
        // ── Live autocomplete (desktop parity): suggestions appear AS YOU TYPE,
        // before submitting. Hashtags + people, debounced 300 ms.
        val suggestions: SearchResults? = null,
        val suggestLoading: Boolean = false,
        // ── Submitted-search RESULTS mode: Posts / People / Tools / Clips.
        // The browse tabs (Trending / News / Clips) never absorb search results.
        val searchSubmitted: Boolean = false,
        /** The query the results on screen are for (the field may be edited since). */
        val submittedQuery: String = "",
        val results: SearchResults? = null,
        val resultsLoading: Boolean = false,
        val resultTab: ResultTab = ResultTab.POSTS,
        val postSort: PostSort = PostSort.LATEST,
        /** Posts results per sort, sorted and paged by the server; reset with each new query. */
        val sortedPosts: Map<PostSort, SortedPosts> = emptyMap(),
        /** The results' Clips tab (`GET /search?type=clips`); null = not fetched for this query yet. */
        val resultClips: List<Post>? = null,
        val resultClipsLoading: Boolean = false,
        val resultClipsFailed: Boolean = false,
    ) {
        /** News, filtered client-side by the live query (web parity). */
        val filteredNews: List<Post>
            get() {
                val q = query.trim()
                if (q.isEmpty()) return news
                return news.filter {
                    it.content.contains(q, ignoreCase = true) ||
                        it.authorName.contains(q, ignoreCase = true) ||
                        it.authorHandle.contains(q, ignoreCase = true)
                }
            }
    }

    // Every section opens on whatever the app already fetched, so re-entering
    // Search paints instantly instead of spinning through the same requests
    // again (client 2026-08-16, issue 6). Clips are the exception: the brief
    // wants a new set on every visit.
    private val _ui = MutableStateFlow(
        UiState(
            trendingHero = searchCache.trending?.hero,
            topics = searchCache.trending?.topics.orEmpty(),
            newsCards = searchCache.newsCards ?: SearchNewsResponse(),
            news = searchCache.news?.posts.orEmpty(),
            newsCursor = searchCache.news?.cursor,
        )
    )
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var suggestJob: Job? = null
    private var clipsJob: Job? = null
    private var resultClipsJob: Job? = null
    private var startedBefore = false

    init {
        loadTrending()
        loadNews()
        loadNewsCards()
    }

    /** Hero + ranked list (`GET /trending`, falling back to `/trending/topics`). */
    private fun loadTrending() {
        if (searchCache.trendingIsFresh) return
        // Only spin when there is nothing to show; a stale list stays up while
        // it revalidates rather than flashing back to a spinner.
        _ui.update { it.copy(topicsLoading = it.topics.isEmpty() && it.trendingHero == null) }
        viewModelScope.launch {
            val page = runCatching { searchRepository.trending() }.getOrNull()
            if (page != null) searchCache.putTrending(page)
            _ui.update {
                it.copy(
                    trendingHero = if (page != null) page.hero else it.trendingHero,
                    topics = page?.topics ?: it.topics,
                    topicsLoading = false,
                )
            }
        }
    }

    /** The curated News cards. A server without `GET /news` just shows none. */
    private fun loadNewsCards() {
        if (searchCache.newsCardsAreFresh) return
        viewModelScope.launch {
            val cards = runCatching { searchRepository.newsCards() }.getOrNull() ?: return@launch
            searchCache.putNewsCards(cards)
            _ui.update { it.copy(newsCards = cards) }
        }
    }

    private fun loadNews() {
        if (searchCache.newsIsFresh) return
        _ui.update { it.copy(newsLoading = it.news.isEmpty()) }
        viewModelScope.launch {
            val page = runCatching { postRepository.newsPosts(cursor = null, limit = 20) }.getOrNull()
            if (page != null) searchCache.putNews(page.items, page.nextCursor)
            _ui.update {
                it.copy(
                    news = page?.items ?: it.news,
                    newsCursor = if (page != null) page.nextCursor else it.newsCursor,
                    newsLoading = false,
                )
            }
        }
    }

    fun loadMoreNews() {
        val cursor = _ui.value.newsCursor ?: return
        if (_ui.value.newsLoadingMore) return
        _ui.update { it.copy(newsLoadingMore = true) }
        viewModelScope.launch {
            val page = runCatching { postRepository.newsPosts(cursor = cursor, limit = 20) }.getOrNull()
            _ui.update { state ->
                val existing = state.news.map { it.id }.toSet()
                state.copy(
                    news = state.news + page?.items.orEmpty().filter { it.id !in existing },
                    newsCursor = page?.nextCursor,
                    newsLoadingMore = false,
                )
            }
            // Keep the cache in step so returning restores the whole scrollback.
            _ui.value.let { searchCache.putNews(it.news, it.newsCursor) }
        }
    }

    /**
     * A new set of clips for the grid: the Clips stream's first page without a
     * cursor, which the server treats as a new random session — clips the
     * viewer hasn't played first, already-played ones only once those run out.
     */
    fun loadClips() {
        clipsJob?.cancel()
        _ui.update { it.copy(clips = emptyList(), clipsLoading = true, clipsFailed = false) }
        clipsJob = viewModelScope.launch {
            val page = runCatching {
                postRepository.feed(PostRepository.FeedKind.FOR_YOU, cursor = null, limit = CLIPS_GRID, contentType = "video")
            }.getOrNull()
            _ui.update {
                it.copy(
                    clips = page?.items.orEmpty().filter { p -> p.heroMediaUrl != null },
                    clipsLoading = false,
                    clipsFailed = page == null,
                )
            }
        }
    }

    /**
     * The page came back into view (its nav entry started again): returning
     * from a clip, another screen or the background deals the Clips grid anew.
     * The first start is the page opening, which the tab switch covers.
     */
    fun onScreenStarted() {
        val s = _ui.value
        if (startedBefore && s.tab == SearchTab.CLIPS && !s.searchSubmitted && s.query.isBlank()) loadClips()
        startedBefore = true
    }

    fun onQueryChange(query: String) {
        _ui.update { it.copy(query = query) }
        scheduleSuggestions()
    }

    /**
     * Switching to Clips always deals a new set. Trending and News re-check
     * their curated cards (a no-op inside the 60 s cache), so a card an admin
     * just published or took down shows without leaving Search.
     */
    fun selectTab(tab: SearchTab) {
        if (_ui.value.tab == tab) return
        _ui.update { it.copy(tab = tab) }
        when (tab) {
            SearchTab.TRENDING -> loadTrending()
            SearchTab.NEWS -> loadNewsCards()
            SearchTab.CLIPS -> loadClips()
        }
    }

    /** Follow / unfollow a matched account. */
    fun toggleFollow(userId: String) {
        val currentlyFollowing = _ui.value.followState[userId] == true
        viewModelScope.launch {
            try {
                val now = if (currentlyFollowing) followRepository.unfollow(userId)
                else followRepository.follow(userId)
                _ui.update { it.copy(followState = it.followState + (userId to now)) }
            } catch (_: ApiError) {
                // leave state unchanged on failure
            }
        }
    }

    fun clearQuery() {
        exitResults()
        suggestJob?.cancel()
        suggestJob = null
        _ui.update { it.copy(query = "", suggestions = null, suggestLoading = false) }
    }

    /** Run the submitted search → RESULTS mode, leaving the browse tabs untouched. */
    fun submitSearch() {
        val q = _ui.value.query.trim()
        if (q.isEmpty()) return
        // A repeat of a query already run lands instantly; only a stale one goes
        // back to the network, and then behind the results already on screen.
        val cached = searchCache.results(q)
        resultClipsJob?.cancel()
        _ui.update {
            it.copy(
                searchSubmitted = true, submittedQuery = q,
                // Every new search opens on Latest, even if Top was picked for the last one.
                postSort = if (q == it.submittedQuery) it.postSort else PostSort.LATEST,
                sortedPosts = if (q == it.submittedQuery) it.sortedPosts else emptyMap(),
                resultsLoading = cached == null, results = cached,
                resultClips = null, resultClipsLoading = false, resultClipsFailed = false,
            )
        }
        if (_ui.value.resultTab == ResultTab.CLIPS) loadResultClips()
        cached?.let { adoptUsers(it) }
        if (cached != null && searchCache.resultsAreFresh(q)) return
        viewModelScope.launch {
            val res = runCatching { searchRepository.search(q, SearchScope.ALL, limit = 25) }.getOrNull()
            if (res != null) {
                searchCache.putResults(q, res)
                adoptUsers(res)
            }
            _ui.update { it.copy(resultsLoading = false, results = res ?: it.results) }
        }
    }

    /** The results' Clips tab: video posts matching the submitted query (`type=clips`). */
    fun loadResultClips() {
        val q = _ui.value.submittedQuery
        if (q.isEmpty()) return
        resultClipsJob?.cancel()
        _ui.update { it.copy(resultClipsLoading = true, resultClipsFailed = false) }
        resultClipsJob = viewModelScope.launch {
            val clips = runCatching { searchRepository.clips(q, limit = RESULT_CLIPS) }.getOrNull()
            _ui.update {
                it.copy(
                    resultClips = clips?.filter { p -> p.heroMediaUrl != null } ?: emptyList(),
                    resultClipsLoading = false,
                    resultClipsFailed = clips == null,
                )
            }
        }
    }

    /**
     * Seed the profile cache with the accounts a search matched. Opening one of
     * them then paints its header in the same frame instead of waiting on
     * `GET /users/:username` (client 2026-08-16, issue 6).
     */
    private fun adoptUsers(results: SearchResults) {
        results.users?.let { profileCache.seed(it) }
    }

    /** Leave results mode (system back / X) — back to Trending / News / Clips. */
    fun exitResults() {
        resultClipsJob?.cancel()
        _ui.update {
            it.copy(
                searchSubmitted = false, results = null, resultsLoading = false,
                resultClips = null, resultClipsLoading = false, resultClipsFailed = false,
            )
        }
    }

    fun selectResultTab(tab: ResultTab) {
        _ui.update { it.copy(resultTab = tab) }
        val s = _ui.value
        if (tab == ResultTab.CLIPS && s.searchSubmitted && s.resultClips == null && !s.resultClipsLoading) loadResultClips()
    }

    /** The next server page of [sort]'s Posts results; a no-op while one is loading or the list is spent. */
    fun loadPosts(sort: PostSort) {
        val q = _ui.value.submittedQuery
        val cur = _ui.value.sortedPosts[sort] ?: SortedPosts()
        if (q.isEmpty() || cur.loading || cur.done) return
        _ui.update { it.copy(sortedPosts = it.sortedPosts + (sort to cur.copy(loading = true, failed = false))) }
        viewModelScope.launch {
            val got = runCatching { searchRepository.posts(q, sort.wire, offset = cur.posts.size, limit = POSTS_PAGE) }.getOrNull()
            _ui.update { st ->
                if (st.submittedQuery != q) return@update st
                val prev = st.sortedPosts[sort] ?: SortedPosts()
                val next = if (got == null) prev.copy(loading = false, failed = true)
                else SortedPosts((prev.posts + got).distinctBy { p -> p.id }, loading = false, done = got.size < POSTS_PAGE)
                st.copy(sortedPosts = st.sortedPosts + (sort to next))
            }
        }
    }

    fun selectPostSort(sort: PostSort) {
        _ui.update { it.copy(postSort = sort) }
    }

    /** Like/unlike a tool card shown in the Tools results. */
    fun toggleToolLike(tool: com.lokips.android.data.model.Tool) {
        viewModelScope.launch {
            val liked = tool.isLiked
            runCatching { if (liked) toolRepository.unlike(tool.id) else toolRepository.like(tool.id) }
                .onSuccess {
                    _ui.update { st ->
                        st.copy(results = st.results?.copy(tools = st.results.tools?.map { t ->
                            if (t.id == tool.id) t.copy(isLiked = !liked, likes = t.likes + if (liked) -1 else 1) else t
                        }))
                    }
                    // Keep the cached copy in step, or re-entering these results
                    // would show the like undone.
                    _ui.value.let { st ->
                        st.results?.let { searchCache.putResults(st.submittedQuery, it) }
                    }
                }
        }
    }

    /**
     * Debounced (300 ms) autocomplete: hashtags and accounts for the typed
     * query. A query typed before (backspacing through a word) resolves from
     * cache with no debounce and no spinner.
     */
    private fun scheduleSuggestions() {
        suggestJob?.cancel()
        val q = _ui.value.query.trim()
        if (q.isEmpty()) {
            _ui.update { it.copy(suggestions = null, suggestLoading = false) }
            return
        }
        val cached = searchCache.suggestions(q)
        if (cached != null) {
            _ui.update { it.copy(suggestions = cached, suggestLoading = false) }
            if (searchCache.suggestionsAreFresh(q)) return
        }
        suggestJob = viewModelScope.launch {
            delay(300)
            _ui.update { it.copy(suggestLoading = true) }
            val sugg = runCatching { searchRepository.search(q, SearchScope.ALL, limit = 8) }.getOrNull()
            if (sugg != null) {
                searchCache.putSuggestions(q, sugg)
                adoptUsers(sugg)
            }
            _ui.update { it.copy(suggestions = sugg ?: it.suggestions, suggestLoading = false) }
        }
    }

    companion object {
        /** One full 3-column grid; the brief asks for at least 20. */
        const val CLIPS_GRID = 21
        /** The results' Clips tab (the endpoint allows up to 50). */
        const val RESULT_CLIPS = 30
        const val POSTS_PAGE = 25
    }
}
