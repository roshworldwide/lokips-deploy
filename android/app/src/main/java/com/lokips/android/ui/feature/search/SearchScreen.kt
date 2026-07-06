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
import androidx.compose.foundation.border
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
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.SearchClub
import com.lokips.android.data.model.SearchJob
import com.lokips.android.data.model.SearchResults
import com.lokips.android.data.model.SearchScope
import com.lokips.android.data.model.SearchTool
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.JobRepository
import com.lokips.android.data.repository.SearchRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.ui.app.LocalFeedStore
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
    onOpenJob: (String) -> Unit = {},
    viewModel: SearchViewModel = hiltViewModel(),
) {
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

    SearchContent(
        ui = ui,
        onOpenDrawer = onOpenDrawer,
        onQueryChange = { viewModel.onQueryChange(it) },
        onSubmit = { viewModel.commitRecent() },
        onClear = { viewModel.clearQuery() },
        onVoice = { voiceLauncher.launch(voiceIntent()) },
        onSelectScope = { viewModel.selectScope(it) },
        onTapRecent = { viewModel.onQueryChange(it) },
        onRemoveRecent = { viewModel.removeRecent(it) },
        onClearRecents = { viewModel.clearRecents() },
        onSelectFilter = { viewModel.selectFilter(it) },
        onToggleFollow = { viewModel.toggleFollow(it) },
        onOpenPost = onOpenPost,
        onOpenProfile = onOpenProfile,
        onOpenHashtag = onOpenHashtag,
        onOpenJob = onOpenJob,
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
    onOpenDrawer: () -> Unit,
    onQueryChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onClear: () -> Unit,
    onVoice: () -> Unit,
    onSelectScope: (SearchScope) -> Unit,
    onTapRecent: (String) -> Unit,
    onRemoveRecent: (String) -> Unit,
    onClearRecents: () -> Unit,
    onSelectFilter: (SearchFilter) -> Unit,
    onToggleFollow: (String) -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenJob: (String) -> Unit = {},
    cachePosts: (List<Post>) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        SearchTopBar(onOpenDrawer)
        SearchField(
            query = ui.query,
            onQueryChange = onQueryChange,
            onSubmit = onSubmit,
            onClear = onClear,
            onVoice = onVoice,
        )
        ScopeBar(selected = ui.scope, onSelect = onSelectScope)
        HorizontalDivider(color = colors.border)

        ResultsList(
            ui = ui,
            onTapRecent = onTapRecent,
            onRemoveRecent = onRemoveRecent,
            onClearRecents = onClearRecents,
            onSelectFilter = onSelectFilter,
            onToggleFollow = onToggleFollow,
            onOpenPost = onOpenPost,
            onOpenProfile = onOpenProfile,
            onOpenHashtag = onOpenHashtag,
            onOpenJob = onOpenJob,
            cachePosts = cachePosts,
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
    onSelectFilter: (SearchFilter) -> Unit,
    onToggleFollow: (String) -> Unit,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenJob: (String) -> Unit,
    cachePosts: (List<Post>) -> Unit,
) {
    val colors = LokipsTheme.colors
    val trimmed = ui.query.trim()

    when {
        // ── Landing (no query): Recent · Jobs · News ──────────────────────────
        trimmed.isEmpty() -> LandingContent(
            recents = ui.recents,
            jobs = ui.landingJobs,
            onTapRecent = onTapRecent,
            onRemoveRecent = onRemoveRecent,
            onClearRecents = onClearRecents,
            onOpenProfile = onOpenProfile,
            onOpenJob = onOpenJob,
        )

        // ── Active query: scoped results ──────────────────────────────────────
        else -> {
            val combinedPosts = remember(ui.results) { ui.results.combinedPosts() }
            LaunchedEffect(combinedPosts) { if (combinedPosts.isNotEmpty()) cachePosts(combinedPosts) }
            val scopeHasContent = ui.results.hasContent(ui.scope, combinedPosts)

            LazyColumn(Modifier.fillMaxSize()) {
                // Query heading + active-scope subtext (web SearchResultsPage:582-590)
                item {
                    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp)) {
                        Text(
                            "Search results for \"$trimmed\"",
                            style = LokipsType.sans(17, FontWeight.SemiBold),
                            color = colors.ink,
                        )
                        Text(
                            "Showing results in ${ui.scope.label}",
                            style = LokipsType.sans(13),
                            color = colors.muted,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                    }
                }

                // Top / Latest filter pills — Posts & Web Network only (web:552-577)
                if (ui.scope == SearchScope.POSTS || ui.scope == SearchScope.TOOLS) {
                    item { FilterPills(selected = ui.filter, onSelect = onSelectFilter) }
                }

                when {
                    ui.isSearching && !scopeHasContent ->
                        item {
                            Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                                CircularProgressIndicator(color = colors.blue)
                            }
                        }

                    !scopeHasContent ->
                        item { ScopeEmptyState(ui.scope, trimmed) }

                    else -> {
                        if (ui.scope == SearchScope.WHO_TO_FOLLOW) {
                            ui.results.users?.takeIf { it.isNotEmpty() }?.let { users ->
                                items(users, key = { "w-${it.id}" }) { user ->
                                    UserRow(user, ui.followState[user.id] == true, onToggleFollow, onOpenProfile)
                                }
                            }
                        }
                        if (ui.shouldShow(SearchScope.PEOPLE)) {
                            ui.results.users?.takeIf { it.isNotEmpty() }?.let { users ->
                                item { SectionHeader("People") }
                                items(users, key = { "u-${it.id}" }) { user ->
                                    UserRow(user, ui.followState[user.id] == true, onToggleFollow, onOpenProfile)
                                }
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
                                item { SectionHeader("Web Network") }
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
                                item { SectionHeader("Work") }
                                items(jobs, key = { "j-${it.id}" }) { JobRow(it, onOpenJob) }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LandingContent(
    recents: List<String>,
    jobs: List<SearchJob>,
    onTapRecent: (String) -> Unit,
    onRemoveRecent: (String) -> Unit,
    onClearRecents: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenJob: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    LazyColumn(Modifier.fillMaxSize()) {
        if (recents.isNotEmpty()) {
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

        // ── Jobs (product: the idle landing surfaces recent Work in place of the
        //    trending/hashtag list). Sourced from JobRepository via the ViewModel. ─
        if (jobs.isNotEmpty()) {
            item { SectionHeader("Jobs") }
            items(jobs, key = { "lj-${it.id}" }) { job -> JobRow(job, onOpenJob) }
        }

        // ── News (web SearchPage:312-350) — static editorial feed, same as web ──
        item { SectionHeader("News") }
        items(NEWS_POSTS, key = { "n-${it.id}" }) { post -> NewsRow(post, onOpenProfile) }
    }
}

/** Top / Latest segmented pills — port of web SearchResultsPage:552-577. */
@Composable
private fun FilterPills(selected: SearchFilter, onSelect: (SearchFilter) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SearchFilter.entries.forEach { f ->
            val active = selected == f
            Box(
                Modifier
                    .clip(LokipsShapes.pill)
                    .background(if (active) colors.ink else Color.Transparent)
                    .let { if (active) it else it.border(1.dp, colors.border, LokipsShapes.pill) }
                    .clickable(remember { MutableInteractionSource() }, null) { onSelect(f) }
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    f.label,
                    style = LokipsType.sans(14, FontWeight.SemiBold),
                    color = if (active) colors.background else colors.muted,
                )
            }
        }
    }
}

/** Scope-specific empty copy — mirrors web's per-tab strings. */
@Composable
private fun ScopeEmptyState(scope: SearchScope, query: String) {
    val message = when (scope) {
        SearchScope.PEOPLE -> "No people found for '$query'"
        SearchScope.POSTS -> "No posts found for '$query'"
        SearchScope.TOOLS -> "No Web Network tools found for '$query'"
        SearchScope.JOBS -> "No jobs found matching your search"
        SearchScope.WHO_TO_FOLLOW -> "No recommendations found for '$query'. Try a different search."
        SearchScope.CLUBS -> "No clubs found for '$query'"
        SearchScope.HASHTAGS -> "No hashtags found for '$query'"
        SearchScope.ALL -> "No results for '$query'"
    }
    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), Alignment.Center) {
        Text(
            message,
            style = LokipsType.sans(15),
            color = LokipsTheme.colors.muted,
            modifier = Modifier.padding(horizontal = 32.dp),
        )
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
                    Text(user.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                    if (user.isVerified) VerifiedBadge(userType = user.type, size = 14.dp)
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
private fun JobRow(job: SearchJob, onOpenJob: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val subtitle = listOfNotNull(job.company, job.location).joinToString(" · ")
    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable { onOpenJob(job.id) }
                .padding(horizontal = 16.dp, vertical = 10.dp),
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
                if (subtitle.isNotEmpty()) {
                    Text(subtitle, style = LokipsType.sans(13), color = colors.muted)
                }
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

/** Whether the currently selected scope has anything to render. */
private fun SearchResults.hasContent(scope: SearchScope, combinedPosts: List<Post>): Boolean =
    when (scope) {
        SearchScope.ALL -> !isAllEmpty
        SearchScope.PEOPLE, SearchScope.WHO_TO_FOLLOW -> !users.isNullOrEmpty()
        SearchScope.POSTS -> combinedPosts.isNotEmpty()
        SearchScope.HASHTAGS -> hashtag != null
        SearchScope.TOOLS -> !tools.isNullOrEmpty()
        SearchScope.CLUBS -> !clubs.isNullOrEmpty()
        SearchScope.JOBS -> !jobs.isNullOrEmpty()
    }

/** Posts / Web Network result ordering. UI-only, mirroring web (never sent to the API). */
enum class SearchFilter(val label: String) { TOP("Top"), LATEST("Latest") }

/** Static news item — mirrors the editorial feed hard-coded in web SearchPage. */
private data class NewsPost(
    val id: String,
    val authorName: String,
    val authorHandle: String,
    val isVerified: Boolean,
    val content: String,
    val timestamp: String,
    val replies: Int,
    val reposts: Int,
    val likes: Int,
)

private val NEWS_POSTS = listOf(
    NewsPost("1", "TechNews Daily", "technews", true,
        "BREAKING: New AI breakthrough in medical diagnosis shows 95% accuracy in early cancer detection. This could revolutionize healthcare worldwide. #AIRevolution #Healthcare #MedicalBreakthrough",
        "2h", 156, 890, 2340),
    NewsPost("2", "Climate Report", "climatereport", true,
        "UPDATE: Global climate summit reaches historic agreement on carbon reduction targets. 195 countries commit to net-zero emissions by 2050. #ClimateChange #Environment #NetZero",
        "4h", 234, 1230, 4560),
    NewsPost("3", "Space Daily", "spacedaily", true,
        "LIVE: SpaceX successfully launches new satellite constellation for global internet coverage. 60 satellites deployed in perfect formation. #SpaceX #Satellites #Internet",
        "6h", 89, 567, 3210),
    NewsPost("4", "Business Wire", "businesswire", true,
        "ANNOUNCEMENT: Major tech companies announce permanent remote work policies affecting 2M+ employees globally. The future of work is here. #RemoteWork #FutureOfWork #Technology",
        "8h", 123, 445, 1890),
    NewsPost("5", "AI Weekly", "aiweekly", true,
        "EXCLUSIVE: OpenAI releases new language model with 10x better reasoning capabilities. Early tests show remarkable improvements in complex problem solving. #MachineLearning #OpenAI #AI",
        "1h", 345, 1890, 5670),
)

@Composable
private fun NewsRow(post: NewsPost, onOpenProfile: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(
                post.authorName, null, size = 42.dp,
                modifier = Modifier.clickable(remember { MutableInteractionSource() }, null) { onOpenProfile(post.authorHandle) },
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(post.authorName, style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.ink)
                    if (post.isVerified) VerifiedBadge(size = 14.dp)
                    Text("@${post.authorHandle}", style = LokipsType.sans(13), color = colors.muted)
                    Text("·", style = LokipsType.sans(13), color = colors.muted)
                    Text(post.timestamp, style = LokipsType.sans(13), color = colors.muted)
                }
                Text(post.content, style = LokipsType.sans(14), color = colors.ink)
                Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                    Text("${post.replies} replies", style = LokipsType.sans(13), color = colors.muted)
                    Text("${post.reposts} reposts", style = LokipsType.sans(13), color = colors.muted)
                    Text("${post.likes} likes", style = LokipsType.sans(13), color = colors.muted)
                }
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

@HiltViewModel
class SearchViewModel @Inject constructor(
    private val searchRepository: SearchRepository,
    private val toolRepository: ToolRepository,
    private val jobRepository: JobRepository,
    private val followRepository: FollowRepository,
    @dagger.hilt.android.qualifiers.ApplicationContext private val context: Context,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val scope: SearchScope = SearchScope.ALL,
        val filter: SearchFilter = SearchFilter.TOP,
        val results: SearchResults = SearchResults(),
        val isSearching: Boolean = false,
        val recents: List<String> = emptyList(),
        /** Recent Work rows shown on the idle landing (replaces the trending list). */
        val landingJobs: List<SearchJob> = emptyList(),
        /** Per-user follow state, keyed by user id (default = not following). */
        val followState: Map<String, Boolean> = emptyMap(),
        val error: ApiError? = null,
    ) {
        // "Who to Follow" reuses the People result set but is its own dedicated tab,
        // so it must not double-render under the People/All sections.
        fun shouldShow(s: SearchScope): Boolean =
            (scope == SearchScope.ALL && s != SearchScope.WHO_TO_FOLLOW) || scope == s
    }

    private val _ui = MutableStateFlow(UiState(recents = RecentSearches.all(context)))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

    init {
        loadLandingJobs()
    }

    /** A few recent jobs for the idle landing (web replaces trending with Work). */
    private fun loadLandingJobs() {
        viewModelScope.launch {
            val jobs = runCatching { jobRepository.list(limit = 8) }
                .getOrDefault(emptyList())
                .map {
                    SearchJob(
                        id = it.id, title = it.title, company = it.company, location = it.location,
                        mode = it.mode?.name?.lowercase(), type = it.type?.name?.lowercase(),
                    )
                }
            _ui.update { it.copy(landingJobs = jobs) }
        }
    }

    fun onQueryChange(query: String) {
        _ui.update { it.copy(query = query) }
        scheduleSearch()
    }

    fun selectScope(scope: SearchScope) {
        if (_ui.value.scope == scope) return
        _ui.update { it.copy(scope = scope) }
        if (_ui.value.query.isNotEmpty()) scheduleSearch()
    }

    /** Top / Latest ordering — UI-only, matching web (not sent to the backend). */
    fun selectFilter(filter: SearchFilter) {
        _ui.update { it.copy(filter = filter) }
    }

    /** Follow / unfollow a recommended or matched account. */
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
        // Keyword shared by the tool/job filters (web strips '#': query.replace('#','')).
        val keyword = query.removePrefix("#")
        try {
            // People / Posts / Hashtags / Clubs come from the unified /search endpoint.
            // Web Network + Work are sourced from their own repositories so they match
            // the web filters exactly (/search omits tool category and job description).
            val needsBase = scope != SearchScope.TOOLS && scope != SearchScope.JOBS
            val base = if (needsBase) searchRepository.search(query, scope = scope) else SearchResults()

            val tools: List<SearchTool>? =
                if (scope == SearchScope.ALL || scope == SearchScope.TOOLS) {
                    runCatching { toolRepository.list(query = keyword, limit = 20) }
                        .getOrDefault(emptyList())
                        .filter {
                            it.name.contains(keyword, ignoreCase = true) ||
                                it.description.contains(keyword, ignoreCase = true) ||
                                it.tagline.contains(keyword, ignoreCase = true) ||
                                it.category?.contains(keyword, ignoreCase = true) == true
                        }
                        .map {
                            SearchTool(
                                id = it.id, name = it.name, slug = it.slug, tagline = it.tagline,
                                category = it.category, imageUrl = it.image, priceInr = it.priceInr,
                            )
                        }
                } else {
                    null
                }

            val jobs: List<SearchJob>? =
                if (scope == SearchScope.ALL || scope == SearchScope.JOBS) {
                    runCatching { jobRepository.list(query = keyword, limit = 20) }
                        .getOrDefault(emptyList())
                        .filter {
                            it.title.contains(keyword, ignoreCase = true) ||
                                it.description.contains(keyword, ignoreCase = true)
                        }
                        .map {
                            SearchJob(
                                id = it.id, title = it.title, company = it.company, location = it.location,
                                mode = it.mode?.name?.lowercase(), type = it.type?.name?.lowercase(),
                            )
                        }
                } else {
                    null
                }

            _ui.update { it.copy(results = base.copy(tools = tools, jobs = jobs), error = null) }
        } catch (e: ApiError) {
            _ui.update { it.copy(error = e) }
        } finally {
            _ui.update { it.copy(isSearching = false) }
        }
    }
}
