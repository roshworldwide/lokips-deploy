package com.lokips.android.ui.feature.search

import android.app.Activity
import android.content.Context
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.TrendingUp
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Newspaper
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.TrendingTopic
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.SearchRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsShapes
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

/** The Search page's tab set — mirrors web `SearchPage` (`SearchTab`). */
enum class SearchTab(val label: String) {
    TRENDING("Trending"),
    NEWS("News"),
    PEOPLE("People"),
}

/**
 * The Search section — rebuilt to match the desktop `src/pages/SearchPage.tsx`:
 * a rounded pill search bar, then exactly three tabs (Trending | News | People,
 * default Trending). Trending is the ranked list from `GET trending/topics`
 * (tap → hashtag feed); News pages `GET posts/news` as standard post cards;
 * People is the live user search (typing also filters News client-side).
 * Section → hamburger top bar; the voice-search mic affordance is kept.
 */
@Composable
fun SearchScreen(
    /**
     * Set = open straight into submitted RESULTS for this query. Hashtag taps
     * pass `#tag` so they land on the same Posts / Web Network / People / Work
     * results a typed search gives (client 2026-08-10).
     */
    initialQuery: String? = null,
    onOpenDrawer: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenTool: (String) -> Unit = {},
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val feedStore = LocalFeedStore.current

    // Seed + submit once per incoming query, so re-tapping the same hashtag from
    // within results still re-runs it (a new nav entry = a new composition).
    LaunchedEffect(initialQuery) {
        if (!initialQuery.isNullOrBlank()) {
            viewModel.onQueryChange(initialQuery)
            viewModel.submitSearch()
        }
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
        onToggleToolLike = { viewModel.toggleToolLike(it) },
        onClear = { viewModel.clearQuery() },
        onVoice = { voiceLauncher.launch(voiceIntent()) },
        onSelectTab = { viewModel.selectTab(it) },
        onTapRecent = { viewModel.onQueryChange(it) },
        onRemoveRecent = { viewModel.removeRecent(it) },
        onClearRecents = { viewModel.clearRecents() },
        onLoadMoreNews = { viewModel.loadMoreNews() },
        onToggleFollow = { viewModel.toggleFollow(it) },
        onOpenPost = onOpenPost,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenTool = onOpenTool,
        cachePosts = { feedStore.cache(it) },
    )
}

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
    onToggleToolLike: (com.lokips.android.data.model.Tool) -> Unit = {},
    onOpenTool: (String) -> Unit = {},
    onClear: () -> Unit = {},
    onVoice: () -> Unit = {},
    onSelectTab: (SearchTab) -> Unit = {},
    onTapRecent: (String) -> Unit = {},
    onRemoveRecent: (String) -> Unit = {},
    onClearRecents: () -> Unit = {},
    onLoadMoreNews: () -> Unit = {},
    onToggleFollow: (String) -> Unit = {},
    onOpenPost: (String) -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenHashtag: (String) -> Unit = {},
    cachePosts: (List<Post>) -> Unit = {},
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
            isSearching = ui.isSearching,
            onQueryChange = onQueryChange,
            onSubmit = onSubmit,
            onClear = onClear,
            onVoice = onVoice,
        )

        // ── RESULTS mode: Posts / Web Network / People / Work ───────────────
        // The browse tabs (Trending / News / People) stay browse-only; a
        // submitted search shows its own sectioned results (desktop/iOS parity).
        if (ui.searchSubmitted) {
            SearchResultsSection(
                ui = ui,
                onSelectResultTab = onSelectResultTab,
                onSelectPostSort = onSelectPostSort,
                onOpenPost = onOpenPost,
                onOpenProfile = onOpenProfile,
                onOpenHashtag = onOpenHashtag,
                onOpenTool = onOpenTool,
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
        HorizontalDivider(color = colors.border)

        when (ui.tab) {
            SearchTab.TRENDING -> TrendingTab(
                topics = ui.topics,
                isLoading = ui.topicsLoading,
                onOpenHashtag = onOpenHashtag,
            )

            SearchTab.NEWS -> NewsTab(
                posts = ui.filteredNews,
                isLoading = ui.newsLoading,
                isLoadingMore = ui.newsLoadingMore,
                hasMore = ui.newsCursor != null,
                onLoadMore = onLoadMoreNews,
                onOpenPost = onOpenPost,
                onOpenProfile = onOpenProfile,
                onOpenHashtag = onOpenHashtag,
                cachePosts = cachePosts,
            )

            SearchTab.PEOPLE -> PeopleTab(
                query = ui.query,
                users = ui.people,
                isSearching = ui.isSearching,
                recents = ui.recents,
                followState = ui.followState,
                onTapRecent = onTapRecent,
                onRemoveRecent = onRemoveRecent,
                onClearRecents = onClearRecents,
                onToggleFollow = onToggleFollow,
                onOpenProfile = onOpenProfile,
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
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(u.name, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            if (u.isVerified) VerifiedBadge(size = 13.dp)
                            BotBadge(u.badgeLabel)
                        }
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

/** Sectioned results of a submitted search — Posts / Web Network / People / Work. */
@Composable
private fun SearchResultsSection(
    ui: SearchViewModel.UiState,
    onSelectResultTab: (ResultTab) -> Unit,
    onSelectPostSort: (PostSort) -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenTool: (String) -> Unit,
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
            // Hashtag queries return hashtagPosts; plain queries return posts.
            val basePosts = (results.posts ?: emptyList()) + (results.hashtagPosts ?: emptyList())
            val posts = basePosts.distinctBy { it.id }.let { list ->
                when (ui.postSort) {
                    PostSort.TOP -> list.sortedByDescending { it.likes + it.comments }
                    PostSort.LATEST -> list.sortedByDescending { it.createdAt }
                }
            }
            LaunchedEffect(posts) { if (posts.isNotEmpty()) cachePosts(posts) }
            Column(Modifier.fillMaxSize()) {
                // Top / Latest toggle (desktop parity).
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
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
                                .clickable { onSelectPostSort(sort) }
                                .padding(horizontal = 14.dp, vertical = 5.dp),
                        )
                    }
                }
                if (posts.isEmpty()) {
                    ResultsEmpty("No posts found for \"${ui.query.trim()}\"")
                } else {
                    LazyColumn(Modifier.fillMaxSize()) {
                        items(posts, key = { it.id }) { post ->
                            PostCardView(post, onOpenDetail = { onOpenPost(it.id) }, onOpenProfile = onOpenProfile, onOpenHashtag = onOpenHashtag)
                            HorizontalDivider(color = colors.border)
                        }
                    }
                }
            }
        }

        ResultTab.WEB_NETWORK -> {
            // FULL tool cards, exactly like the Web Network grid — not names.
            val tools = results.tools ?: emptyList()
            if (tools.isEmpty()) {
                ResultsEmpty("No tools or projects found for \"${ui.query.trim()}\"")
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
            modifier = Modifier.align(Alignment.CenterStart).size(26.dp).clickable { onOpenDrawer() },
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
) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .clip(LokipsShapes.pill)
            .background(colors.hover)
            .padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (isSearching) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
        } else {
            Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(20.dp))
        }
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) {
                Text("Search for people, topics, or AI tools...", style = LokipsType.sans(16), color = colors.muted)
            }
            BasicTextField(
                value = query,
                onValueChange = onQueryChange,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 16.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { onSubmit() }),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (query.isEmpty()) {
            Icon(
                Icons.Filled.Mic, "Voice search", tint = colors.muted,
                modifier = Modifier.size(20.dp).clickable(remember { MutableInteractionSource() }, null) { onVoice() },
            )
        } else {
            Icon(
                Icons.Filled.Cancel, "Clear", tint = colors.muted,
                modifier = Modifier.size(20.dp).clickable(remember { MutableInteractionSource() }, null) { onClear() },
            )
        }
    }
}

/** Trending | News | People — icon + label with an underline, like web's X-style tabs. */
@Composable
private fun TabBar(selected: SearchTab, onSelect: (SearchTab) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().height(44.dp)) {
        SearchTab.entries.forEach { tab ->
            val isSelected = selected == tab
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxSize()
                    .clickable(remember { MutableInteractionSource() }, null) { onSelect(tab) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        tab.icon,
                        null,
                        tint = if (isSelected) colors.blue else colors.muted,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        tab.label,
                        style = LokipsType.sans(14, if (isSelected) FontWeight.Bold else FontWeight.Medium),
                        color = if (isSelected) colors.blue else colors.muted,
                    )
                }
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(3.dp)
                        .padding(horizontal = 24.dp)
                        .background(if (isSelected) colors.blue else Color.Transparent, LokipsShapes.pill),
                )
            }
        }
    }
}

private val SearchTab.icon: ImageVector
    get() = when (this) {
        SearchTab.TRENDING -> Icons.AutoMirrored.Filled.TrendingUp
        SearchTab.NEWS -> Icons.Filled.Newspaper
        SearchTab.PEOPLE -> Icons.Filled.People
    }

// ─────────────────────────────── TRENDING ───────────────────────────────

@Composable
private fun TrendingTab(
    topics: List<TrendingTopic>,
    isLoading: Boolean,
    onOpenHashtag: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    when {
        isLoading && topics.isEmpty() ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        topics.isEmpty() ->
            Column(
                Modifier.fillMaxWidth().padding(vertical = 48.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("No trending topics currently", style = LokipsType.sans(15), color = colors.muted)
                Text("Trending topics appear as people post", style = LokipsType.sans(12), color = colors.muted)
            }

        else -> LazyColumn(Modifier.fillMaxSize()) {
            items(topics.size, key = { topics[it].tag }) { index ->
                TrendingRow(rank = index + 1, topic = topics[index], onOpenHashtag = onOpenHashtag)
            }
        }
    }
}

@Composable
private fun TrendingRow(rank: Int, topic: TrendingTopic, onOpenHashtag: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Column(
            Modifier
                .fillMaxWidth()
                .clickable { onOpenHashtag(topic.tag.removePrefix("#")) }
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text("$rank · Trending", style = LokipsType.sans(12), color = colors.muted)
            Text("#${topic.tag.removePrefix("#")}", style = LokipsType.sans(17, FontWeight.Bold), color = colors.ink)
            Text(
                "${CompactNumber.format(topic.count)} ${if (topic.count == 1) "post" else "posts"}",
                style = LokipsType.sans(13),
                color = colors.muted,
            )
        }
        HorizontalDivider(color = colors.border)
    }
}

// ─────────────────────────────── NEWS ───────────────────────────────

@Composable
private fun NewsTab(
    posts: List<Post>,
    isLoading: Boolean,
    isLoadingMore: Boolean,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    cachePosts: (List<Post>) -> Unit,
) {
    val colors = LokipsTheme.colors
    LaunchedEffect(posts) { if (posts.isNotEmpty()) cachePosts(posts) }

    when {
        isLoading && posts.isEmpty() ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        posts.isEmpty() ->
            Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), Alignment.Center) {
                Text(
                    "No news right now",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
            }

        else -> LazyColumn(Modifier.fillMaxSize()) {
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

// ─────────────────────────────── PEOPLE ───────────────────────────────

@Composable
private fun PeopleTab(
    query: String,
    users: List<User>,
    isSearching: Boolean,
    recents: List<String>,
    followState: Map<String, Boolean>,
    onTapRecent: (String) -> Unit,
    onRemoveRecent: (String) -> Unit,
    onClearRecents: () -> Unit,
    onToggleFollow: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val trimmed = query.trim()

    when {
        // No query yet: recent searches (existing pattern), else a hint.
        trimmed.isEmpty() -> LazyColumn(Modifier.fillMaxSize()) {
            if (recents.isEmpty()) {
                item {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), Alignment.Center) {
                        Text("Search for people to connect with", style = LokipsType.sans(15), color = colors.muted)
                    }
                }
            } else {
                item {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Recent", style = LokipsType.sans(15, FontWeight.Bold), color = colors.ink)
                        Box(Modifier.weight(1f))
                        Text(
                            "Clear",
                            style = LokipsType.sans(14, FontWeight.SemiBold),
                            color = colors.blue,
                            modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) { onClearRecents() },
                        )
                    }
                }
                items(recents, key = { "r-$it" }) { term ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable { onTapRecent(term) }
                            .padding(horizontal = 16.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Icon(Icons.Filled.History, null, tint = colors.muted, modifier = Modifier.size(20.dp))
                        Text(term, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.weight(1f))
                        Icon(
                            Icons.Filled.Close, "Remove", tint = colors.muted,
                            modifier = Modifier.size(16.dp).clickable(remember { MutableInteractionSource() }, null) { onRemoveRecent(term) },
                        )
                    }
                }
            }
        }

        isSearching && users.isEmpty() ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        users.isEmpty() ->
            Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), Alignment.Center) {
                Text("No people found for '$trimmed'", style = LokipsType.sans(15), color = colors.muted)
            }

        else -> LazyColumn(Modifier.fillMaxSize()) {
            items(users, key = { it.id }) { user ->
                UserRow(user, followState[user.id] == true, onToggleFollow, onOpenProfile)
            }
        }
    }
}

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
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(user.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    if (user.isVerified) VerifiedBadge(userType = user.type, size = 14.dp)
                    BotBadge(user.badgeLabel)
                }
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

/** Recent search terms, most-recent first, capped at 10 — port of iOS `RecentSearches`. */
private object RecentSearches {
    private const val PREFS = "lokips_search"
    private const val KEY = "recent_searches"
    private const val SEP = " "

    fun all(context: Context): List<String> =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY, null)
            ?.split(SEP)
            ?.filter { it.isNotEmpty() }
            ?: emptyList()

    fun add(context: Context, term: String) {
        val list = (listOf(term) + all(context).filter { !it.equals(term, ignoreCase = true) }).take(10)
        write(context, list)
    }

    fun remove(context: Context, term: String) = write(context, all(context).filter { it != term })

    fun clear(context: Context) = write(context, emptyList())

    private fun write(context: Context, list: List<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY, list.joinToString(SEP)).apply()
    }
}

private fun voiceIntent(): Intent =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_PROMPT, "Search Lokips")
    }

/** Tabs of the submitted-search results view (desktop/iOS parity). */
enum class ResultTab(val label: String) { POSTS("Posts"), WEB_NETWORK("Web Network"), PEOPLE("People") }

/** Sort for the Posts results: Top = most engaged, Latest = newest. */
enum class PostSort(val label: String) { TOP("Top"), LATEST("Latest") }

@HiltViewModel
class SearchViewModel @Inject constructor(
    private val searchRepository: SearchRepository,
    private val postRepository: PostRepository,
    private val userRepository: UserRepository,
    private val followRepository: FollowRepository,
    private val toolRepository: com.lokips.android.data.repository.ToolRepository,
    private val searchCache: com.lokips.android.store.SearchCache,
    private val profileCache: com.lokips.android.store.ProfileCache,
    @dagger.hilt.android.qualifiers.ApplicationContext private val context: Context,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val tab: SearchTab = SearchTab.TRENDING,
        // Trending
        val topics: List<TrendingTopic> = emptyList(),
        val topicsLoading: Boolean = false,
        // News (cursor-paged)
        val news: List<Post> = emptyList(),
        val newsCursor: String? = null,
        val newsLoading: Boolean = false,
        val newsLoadingMore: Boolean = false,
        // People
        val people: List<User> = emptyList(),
        val isSearching: Boolean = false,
        /** Per-user follow state, keyed by user id (default = not following). */
        val followState: Map<String, Boolean> = emptyMap(),
        val recents: List<String> = emptyList(),
        val error: ApiError? = null,
        // ── Submitted-search RESULTS mode (desktop/iOS parity) ──────────────
        // Searching shows Posts / Web Network / People / Work sections; the
        // browse tabs (Trending / News / People) never absorb search results.
        // ── Live autocomplete (desktop parity): suggestions appear AS YOU TYPE,
        // before submitting. Hashtags + people, debounced 300 ms.
        val suggestions: SearchResults? = null,
        val suggestLoading: Boolean = false,
        val searchSubmitted: Boolean = false,
        val results: SearchResults? = null,
        val resultsLoading: Boolean = false,
        val resultTab: ResultTab = ResultTab.POSTS,
        val postSort: PostSort = PostSort.TOP,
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
    // Search paints instantly instead of spinning through the same three
    // requests again (client 2026-08-16, issue 6).
    private val _ui = MutableStateFlow(
        UiState(
            recents = RecentSearches.all(context),
            topics = searchCache.topics.orEmpty(),
            news = searchCache.news?.posts.orEmpty(),
            newsCursor = searchCache.news?.cursor,
            people = searchCache.suggestedPeople.orEmpty(),
        )
    )
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

    init {
        loadTrending()
        loadNews()
        // Seed the People tab so it shows who-to-follow before anything is typed.
        schedulePeopleSearch()
    }

    private fun loadTrending() {
        if (searchCache.topicsAreFresh) return
        // Only spin when there is nothing to show; a stale list stays up while
        // it revalidates rather than flashing back to a spinner.
        _ui.update { it.copy(topicsLoading = it.topics.isEmpty()) }
        viewModelScope.launch {
            val topics = runCatching { searchRepository.trendingTopics() }.getOrNull()
            if (topics != null) searchCache.putTopics(topics)
            _ui.update { it.copy(topics = topics ?: it.topics, topicsLoading = false) }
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

    fun onQueryChange(query: String) {
        _ui.update { it.copy(query = query) }
        schedulePeopleSearch()
    }

    fun selectTab(tab: SearchTab) {
        if (_ui.value.tab == tab) return
        _ui.update { it.copy(tab = tab) }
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
        searchJob?.cancel()
        searchJob = null
        _ui.update { it.copy(query = "", people = emptyList(), isSearching = false, suggestions = null, suggestLoading = false) }
    }

    /** On submit: persist the term as a recent (matches iOS `.onSubmit`). */
    fun commitRecent() {
        val q = _ui.value.query.trim()
        if (q.length >= 2) {
            RecentSearches.add(context, q)
            _ui.update { it.copy(recents = RecentSearches.all(context)) }
        }
    }

    /**
     * Run the submitted search → RESULTS mode (Posts / Web Network / People),
     * leaving the browse tabs untouched. Desktop/iOS parity.
     */
    fun submitSearch() {
        val q = _ui.value.query.trim()
        if (q.isEmpty()) return
        commitRecent()
        // A repeat of a query already run lands instantly; only a stale one goes
        // back to the network, and then behind the results already on screen.
        val cached = searchCache.results(q)
        _ui.update {
            it.copy(searchSubmitted = true, resultsLoading = cached == null, results = cached)
        }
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

    /**
     * Seed the profile cache with the accounts a search matched. Opening one of
     * them then paints its header in the same frame instead of waiting on
     * `GET /users/:username` (client 2026-08-16, issue 6).
     */
    private fun adoptUsers(results: SearchResults) {
        results.users?.let { profileCache.seed(it) }
    }

    /** Leave results mode (system back / X) — back to Trending/News/People. */
    fun exitResults() {
        _ui.update { it.copy(searchSubmitted = false, results = null, resultsLoading = false) }
    }

    fun selectResultTab(tab: ResultTab) {
        _ui.update { it.copy(resultTab = tab) }
    }

    fun selectPostSort(sort: PostSort) {
        _ui.update { it.copy(postSort = sort) }
    }

    /** Like/unlike a tool card shown in the Web Network results. */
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
                        st.results?.let { searchCache.putResults(st.query.trim(), it) }
                    }
                }
        }
    }

    fun removeRecent(term: String) {
        RecentSearches.remove(context, term)
        _ui.update { it.copy(recents = RecentSearches.all(context)) }
    }

    fun clearRecents() {
        RecentSearches.clear(context)
        _ui.update { it.copy(recents = emptyList()) }
    }

    /** Debounced (300ms) user search backing the People tab. */
    private fun schedulePeopleSearch() {
        searchJob?.cancel()
        val q = _ui.value.query.trim()
        if (q.isEmpty()) {
            // Empty query = BROWSE, not "no results": fill the People tab with
            // who-to-follow suggestions so it isn't blank until you type
            // (client 2026-08-10). Search RESULTS stay query-driven.
            _ui.update {
                it.copy(
                    isSearching = false, suggestions = null, suggestLoading = false,
                    people = searchCache.suggestedPeople ?: it.people,
                )
            }
            if (searchCache.suggestedAreFresh) return
            viewModelScope.launch {
                val fallback = runCatching { userRepository.suggested(limit = 10) }.getOrNull() ?: return@launch
                searchCache.putSuggestedPeople(fallback)
                profileCache.seed(fallback)
                if (_ui.value.query.trim().isEmpty()) _ui.update { it.copy(people = fallback) }
            }
            return
        }

        // A query typed before (backspacing through a word, re-running a recent)
        // resolves from cache with no debounce and no spinner.
        val cachedPeople = searchCache.people(q)
        val cachedSuggestions = searchCache.suggestions(q)
        if (cachedPeople != null) {
            _ui.update {
                it.copy(
                    people = cachedPeople, isSearching = false, error = null,
                    suggestions = cachedSuggestions ?: it.suggestions,
                    suggestLoading = cachedSuggestions == null,
                )
            }
            if (searchCache.peopleAreFresh(q) && cachedSuggestions != null) return
        }

        searchJob = viewModelScope.launch {
            delay(300)
            // Still flags the request — the cached-and-fresh case returned above,
            // so anything reaching here really is going to the network.
            _ui.update { it.copy(isSearching = true, suggestLoading = true) }
            try {
                val users = userRepository.search(q, limit = 20)
                searchCache.putPeople(q, users)
                profileCache.seed(users)
                _ui.update { it.copy(people = users, error = null) }
            } catch (e: ApiError) {
                _ui.update { it.copy(error = e) }
            } finally {
                _ui.update { it.copy(isSearching = false) }
            }
            // Autocomplete payload (hashtags + accounts), same endpoint the
            // desktop dropdown uses.
            val sugg = runCatching { searchRepository.search(q, SearchScope.ALL, limit = 8) }.getOrNull()
            if (sugg != null) {
                searchCache.putSuggestions(q, sugg)
                adoptUsers(sugg)
            }
            _ui.update { it.copy(suggestions = sugg ?: it.suggestions, suggestLoading = false) }
        }
    }
}
