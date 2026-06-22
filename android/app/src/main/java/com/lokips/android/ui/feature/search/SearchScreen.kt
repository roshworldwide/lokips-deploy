package com.lokips.android.ui.feature.search

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tag
import androidx.compose.material.icons.filled.Work
import androidx.compose.material.icons.outlined.HelpOutline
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.SearchClub
import com.lokips.android.data.model.SearchJob
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.SearchTool
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.SearchRepository
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.EmptyStateView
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

/**
 * The Search section — port of iOS `SearchView`. Debounced query + underline
 * scope tabs; the backend returns every category on `type=all`, so we render
 * whichever scope is selected from one response. Section → hamburger top bar.
 */
@Composable
fun SearchScreen(
    onOpenDrawer: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val feedStore = LocalFeedStore.current

    val voiceLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                ?.takeIf { it.isNotBlank() }
            if (spoken != null) viewModel.onQueryChange(spoken)
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        SearchTopBar(onOpenDrawer)
        SearchField(
            query = ui.query,
            onQueryChange = { viewModel.onQueryChange(it) },
            onSubmit = { viewModel.commitRecent() },
            onClear = { viewModel.clearQuery() },
            onVoice = { voiceLauncher.launch(voiceIntent()) },
        )
        ScopeBar(selected = ui.scope, onSelect = { viewModel.selectScope(it) })
        HorizontalDivider(color = colors.border)

        ResultsList(
            ui = ui,
            onTapRecent = { viewModel.onQueryChange(it) },
            onRemoveRecent = { viewModel.removeRecent(it) },
            onClearRecents = { viewModel.clearRecents() },
            onOpenPost = onOpenPost,
            onOpenProfile = onOpenProfile,
            onOpenHashtag = onOpenHashtag,
            cachePosts = { feedStore.cache(it) },
        )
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

@Composable
private fun SearchField(
    query: String,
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
        Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(20.dp))
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) {
                Text("Search for people, topics, or AI", style = LokipsType.sans(16), color = colors.muted)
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

@Composable
private fun ScopeBar(selected: SearchScope, onSelect: (SearchScope) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .height(44.dp)
            .horizontalScroll(androidx.compose.foundation.rememberScrollState()),
        verticalAlignment = Alignment.Top,
    ) {
        SearchScope.entries.forEach { s ->
            val isSelected = selected == s
            Column(
                modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) { onSelect(s) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    s.label,
                    style = LokipsType.sans(15, if (isSelected) FontWeight.Bold else FontWeight.Normal),
                    color = if (isSelected) colors.ink else colors.muted,
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
                Box(
                    Modifier
                        .height(3.dp)
                        .fillMaxWidth()
                        .background(if (isSelected) colors.blue else Color.Transparent, LokipsShapes.pill),
                )
            }
        }
    }
}

@Composable
private fun ResultsList(
    ui: SearchViewModel.UiState,
    onTapRecent: (String) -> Unit,
    onRemoveRecent: (String) -> Unit,
    onClearRecents: () -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    cachePosts: (List<Post>) -> Unit,
) {
    val colors = LokipsTheme.colors
    val trimmed = ui.query.trim()

    when {
        trimmed.isEmpty() && ui.recents.isEmpty() ->
            EmptyStateView(
                icon = Icons.Filled.Search,
                title = "Search Lokips",
                message = "Find people, posts, hashtags, tools, clubs, and jobs.",
            )

        trimmed.isEmpty() -> LazyColumn(Modifier.fillMaxSize()) {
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
            items(ui.recents, key = { it }) { term ->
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

        ui.isSearching && ui.results.isAllEmpty ->
            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }

        ui.results.isAllEmpty ->
            EmptyStateView(
                icon = Icons.Outlined.HelpOutline,
                title = "No results",
                message = "Try a different word or phrase.",
            )

        else -> {
            val combinedPosts = remember(ui.results) { ui.results.combinedPosts() }
            LaunchedEffect(combinedPosts) { if (combinedPosts.isNotEmpty()) cachePosts(combinedPosts) }

            LazyColumn(Modifier.fillMaxSize()) {
                if (ui.shouldShow(SearchScope.PEOPLE)) {
                    ui.results.users?.takeIf { it.isNotEmpty() }?.let { users ->
                        item { SectionHeader("People") }
                        items(users, key = { "u-${it.id}" }) { UserRow(it, onOpenProfile) }
                    }
                }
                if (ui.shouldShow(SearchScope.POSTS) && combinedPosts.isNotEmpty()) {
                    item { SectionHeader("Posts") }
                    items(combinedPosts, key = { "p-${it.id}" }) { post ->
                        PostCardView(
                            post = post,
                            onOpenDetail = { onOpenPost(it.id) },
                            onOpenProfile = onOpenProfile,
                            onOpenHashtag = onOpenHashtag,
                        )
                    }
                }
                if (ui.shouldShow(SearchScope.HASHTAGS)) {
                    ui.results.hashtag?.let { tag ->
                        item { SectionHeader("Hashtag") }
                        item { HashtagRow(tag, onOpenHashtag) }
                    }
                }
                if (ui.shouldShow(SearchScope.TOOLS)) {
                    ui.results.tools?.takeIf { it.isNotEmpty() }?.let { tools ->
                        item { SectionHeader("Tools") }
                        items(tools, key = { "t-${it.id}" }) { ToolRow(it) }
                    }
                }
                if (ui.shouldShow(SearchScope.CLUBS)) {
                    ui.results.clubs?.takeIf { it.isNotEmpty() }?.let { clubs ->
                        item { SectionHeader("Clubs") }
                        items(clubs, key = { "c-${it.id}" }) { ClubRow(it) }
                    }
                }
                if (ui.shouldShow(SearchScope.JOBS)) {
                    ui.results.jobs?.takeIf { it.isNotEmpty() }?.let { jobs ->
                        item { SectionHeader("Jobs") }
                        items(jobs, key = { "j-${it.id}" }) { JobRow(it) }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String) {
    Text(
        title,
        style = LokipsType.sans(14, FontWeight.Bold),
        color = LokipsTheme.colors.ink,
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
    )
}

@Composable
private fun UserRow(user: User, onOpenProfile: (String) -> Unit) {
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
                    Text(user.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                    if (user.isVerified) VerifiedBadge(userType = user.type, size = 14.dp)
                }
                Text("@${user.username}", style = LokipsType.sans(13), color = colors.muted)
                if (user.bio.isNotEmpty()) {
                    Text(user.bio, style = LokipsType.sans(13), color = colors.muted, maxLines = 2)
                }
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

@Composable
private fun HashtagRow(tag: String, onOpenHashtag: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable { onOpenHashtag(tag.removePrefix("#")) }
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier.size(42.dp).background(colors.blue.copy(alpha = 0.12f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Tag, null, tint = colors.blue, modifier = Modifier.size(20.dp))
            }
            Text(tag, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f))
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted)
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

@Composable
private fun ToolRow(tool: SearchTool) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(tool.name, tool.imageUrl, size = 42.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(tool.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                tool.tagline?.let { Text(it, style = LokipsType.sans(13), color = colors.muted, maxLines = 2) }
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

@Composable
private fun ClubRow(club: SearchClub) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(club.name, club.avatarUrl, size = 42.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(club.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                club.description?.let { Text(it, style = LokipsType.sans(13), color = colors.muted, maxLines = 2) }
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

@Composable
private fun JobRow(job: SearchJob) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier.size(42.dp).background(colors.hover, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Work, null, tint = colors.ink, modifier = Modifier.size(20.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(job.title, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                Text(
                    listOfNotNull(job.company, job.location).joinToString(" · "),
                    style = LokipsType.sans(13),
                    color = colors.muted,
                )
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

/** Recent search terms, most-recent first, capped at 10 — port of iOS `RecentSearches`. */
private object RecentSearches {
    private const val PREFS = "lokips_search"
    private const val KEY = "recent_searches"
    private const val SEP = " "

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

private fun SearchResults.combinedPosts(): List<Post> {
    val seen = HashSet<String>()
    val out = ArrayList<Post>()
    for (source in listOf(posts.orEmpty(), hashtagPosts.orEmpty())) {
        for (p in source) if (seen.add(p.id)) out.add(p)
    }
    return out
}

private val SearchResults.isAllEmpty: Boolean
    get() = users.isNullOrEmpty() &&
        posts.isNullOrEmpty() &&
        hashtagPosts.isNullOrEmpty() &&
        hashtag == null &&
        tools.isNullOrEmpty() &&
        clubs.isNullOrEmpty() &&
        jobs.isNullOrEmpty()

@HiltViewModel
class SearchViewModel @Inject constructor(
    private val searchRepository: SearchRepository,
    @dagger.hilt.android.qualifiers.ApplicationContext private val context: Context,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val scope: SearchScope = SearchScope.ALL,
        val results: SearchResults = SearchResults(),
        val isSearching: Boolean = false,
        val recents: List<String> = emptyList(),
        val error: ApiError? = null,
    ) {
        fun shouldShow(s: SearchScope): Boolean = scope == SearchScope.ALL || scope == s
    }

    private val _ui = MutableStateFlow(UiState(recents = RecentSearches.all(context)))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

    fun onQueryChange(query: String) {
        _ui.update { it.copy(query = query) }
        scheduleSearch()
    }

    fun selectScope(scope: SearchScope) {
        if (_ui.value.scope == scope) return
        _ui.update { it.copy(scope = scope) }
        if (_ui.value.query.isNotEmpty()) scheduleSearch()
    }

    fun clearQuery() {
        searchJob?.cancel()
        searchJob = null
        _ui.update { it.copy(query = "", results = SearchResults(), isSearching = false) }
    }

    /** On submit: persist the term as a recent (matches iOS `.onSubmit`). */
    fun commitRecent() {
        val q = _ui.value.query.trim()
        if (q.length >= 2) {
            RecentSearches.add(context, q)
            _ui.update { it.copy(recents = RecentSearches.all(context)) }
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

    private fun scheduleSearch() {
        searchJob?.cancel()
        val q = _ui.value.query.trim()
        if (q.isEmpty()) {
            _ui.update { it.copy(isSearching = false, results = SearchResults()) }
            return
        }
        searchJob = viewModelScope.launch {
            delay(300)
            performSearch(q, _ui.value.scope)
        }
    }

    private suspend fun performSearch(query: String, scope: SearchScope) {
        _ui.update { it.copy(isSearching = true) }
        try {
            val r = searchRepository.search(query, scope = scope)
            _ui.update { it.copy(results = r, error = null) }
        } catch (e: ApiError) {
            _ui.update { it.copy(error = e) }
        } finally {
            _ui.update { it.copy(isSearching = false) }
        }
    }
}
