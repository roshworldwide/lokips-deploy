package com.lokips.android.ui.feature.messages

import com.lokips.android.ui.components.iconClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.PersonSearch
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.Conversation
import com.lokips.android.data.model.ShareRecipient
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.InboxStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.NameWithBadges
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
 * Pick a user to start a conversation — port of iOS `NewMessageView`. Debounced
 * user search; tapping a result find-or-creates a conversation and navigates in.
 * Pushed → back-arrow top bar.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewMessageScreen(
    onBack: () -> Unit,
    onOpenConversation: (String) -> Unit,
    viewModel: NewMessageViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    val colors = LokipsTheme.colors

    NewMessageContent(
        ui = ui,
        onBack = onBack,
        onQueryChange = { viewModel.onQueryChange(it) },
        onClearQuery = { viewModel.clearQuery() },
        onPick = { userId ->
            viewModel.pick(userId, onOpenConversation) { msg ->
                toast.show(msg, Icons.Filled.Cancel, colors.error)
            }
        },
        onRetry = viewModel::reloadSuggestions,
        onNearEnd = viewModel::loadMoreSuggestions,
    )
}

/**
 * Stateless body of [NewMessageScreen] — extracted so the populated
 * search-results state can be rendered headlessly (Roborazzi) with mock users.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NewMessageContent(
    ui: NewMessageViewModel.UiState,
    onBack: () -> Unit,
    onQueryChange: (String) -> Unit,
    onClearQuery: () -> Unit,
    onPick: (userId: String) -> Unit,
    onRetry: () -> Unit,
    onNearEnd: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Column(
        Modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        TopAppBar(
            title = { Text("New message", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp)
                .clip(LokipsShapes.pill)
                .background(colors.hover)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Filled.Search, null, tint = colors.muted, modifier = Modifier.size(20.dp))
            Box(Modifier.weight(1f)) {
                if (ui.query.isEmpty()) {
                    Text("Search people...", style = LokipsType.sans(16), color = colors.muted)
                }
                BasicTextField(
                    value = ui.query,
                    onValueChange = onQueryChange,
                    textStyle = TextStyle(fontFamily = InterFamily, fontSize = 16.sp, color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (ui.query.isNotEmpty()) {
                Icon(
                    Icons.Filled.Cancel, "Clear", tint = colors.muted,
                    modifier = Modifier.size(18.dp).iconClickable { onClearQuery() },
                )
            }
        }
        HorizontalDivider(color = colors.border)

        val trimmed = ui.query.trim()
        when {
            trimmed.isEmpty() -> Suggestions(ui, onPick, onRetry, onNearEnd)

            ui.isSearching && ui.results.isEmpty() ->
                Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                    CircularProgressIndicator(color = colors.blue)
                }

            ui.results.isEmpty() ->
                EmptyStateView(
                    icon = Icons.Outlined.PersonSearch,
                    title = "No users found",
                )

            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(ui.results, key = { it.id }) { user ->
                    PersonRow(user.name, user.username, user.avatar, user.isVerified, user.subscriptionTier) { onPick(user.id) }
                }
            }
        }
    }
}

/**
 * The list before anything is typed (handoff 27 Oct 2026, item 10, matching
 * iOS `NewMessageView`): `GET /share-recipients` in the server's order —
 * people this account may message, its own followers first — minus anyone it
 * already has a conversation with (requests in either direction are
 * conversations too). Empty states wait for the last page.
 */
@Composable
private fun Suggestions(
    ui: NewMessageViewModel.UiState,
    onPick: (String) -> Unit,
    onRetry: () -> Unit,
    onNearEnd: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val people = ui.visibleSuggestions
    when {
        people.isEmpty() && ui.suggestionsError ->
            Column(Modifier.fillMaxWidth().padding(40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Couldn't load people.", style = LokipsType.sans(15), color = colors.muted)
                Text(
                    "Try again",
                    style = LokipsType.sans(15, FontWeight.SemiBold),
                    color = colors.blue,
                    modifier = Modifier.padding(top = 12.dp).clip(LokipsShapes.pill).clickable(onClick = onRetry).padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }

        people.isEmpty() && !ui.suggestionsDone ->
            Column { repeat(6) { PlaceholderRow() } }

        people.isEmpty() ->
            Text(
                if (ui.followingCount == 0) "When you follow people, they'll show up here."
                else "You've messaged everyone you follow. Search to find someone new.",
                style = LokipsType.sans(15), color = colors.muted,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 40.dp),
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )

        else -> LazyColumn(Modifier.fillMaxSize()) {
            items(people, key = { it.id }) { p ->
                PersonRow(p.name, p.username, p.avatar, p.isVerified, p.plan) { onPick(p.id) }
                if (p.id == people.last().id) androidx.compose.runtime.LaunchedEffect(p.id) { onNearEnd() }
            }
            if (!ui.suggestionsDone) item { PlaceholderRow() }
        }
    }
}

@Composable
private fun PersonRow(
    name: String,
    username: String,
    avatar: String?,
    isVerified: Boolean,
    tier: SubscriptionTier,
    onTap: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 64.dp)
                .clickable { onTap() }
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(name, avatar, size = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                NameWithBadges(name.ifBlank { username }, isVerified, tier, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
                Text("@$username", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted)
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 68.dp))
    }
}

/** Grey circle + two grey bars — the loading state (no spinner). */
@Composable
private fun PlaceholderRow() {
    val tone = LokipsTheme.colors.hover
    Row(
        Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(40.dp).clip(androidx.compose.foundation.shape.CircleShape).background(tone))
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.width(140.dp).height(12.dp).clip(LokipsShapes.pill).background(tone))
            Box(Modifier.width(90.dp).height(10.dp).clip(LokipsShapes.pill).background(tone))
        }
    }
}

@HiltViewModel
class NewMessageViewModel @Inject constructor(
    private val userRepository: UserRepository,
    private val messageRepository: MessageRepository,
    private val inboxStore: InboxStore,
    sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val results: List<User> = emptyList(),
        val isSearching: Boolean = false,
        /** Before typing: share-recipients pages, already minus existing chats. */
        val suggestions: List<ShareRecipient> = emptyList(),
        val suggestionsDone: Boolean = false,
        val suggestionsError: Boolean = false,
        val followingCount: Int = 0,
        /** Chat partners from the inbox (requests included); filtered at render so a late inbox load still applies. */
        val chatPartners: Set<String> = emptySet(),
    ) {
        val visibleSuggestions: List<ShareRecipient>
            get() = suggestions.filter { it.id !in chatPartners }
    }

    private val meId = sessionManager.user?.id.orEmpty()
    private val _ui = MutableStateFlow(UiState(followingCount = sessionManager.user?.following ?: 0))
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null
    private var cursor: String? = null
    private var pageJob: Job? = null

    init {
        viewModelScope.launch {
            inboxStore.conversations.collect { convos ->
                _ui.update { it.copy(chatPartners = chatPartners(convos, meId)) }
            }
        }
        reloadSuggestions()
    }

    fun reloadSuggestions() {
        pageJob?.cancel()
        cursor = null
        _ui.update { it.copy(suggestions = emptyList(), suggestionsDone = false, suggestionsError = false) }
        pageJob = viewModelScope.launch { loadPage(first = true); fillIfFilteredShort() }
    }

    /** The last row came into view; a null cursor (last page) makes this a no-op. */
    fun loadMoreSuggestions() {
        if (pageJob?.isActive == true || cursor == null || _ui.value.suggestionsDone) return
        pageJob = viewModelScope.launch { loadPage(first = false); fillIfFilteredShort() }
    }

    private suspend fun loadPage(first: Boolean) {
        try {
            val page = messageRepository.shareRecipients(cursor = if (first) null else cursor, limit = 30)
            cursor = page.nextCursor
            _ui.update { s ->
                val known = s.suggestions.mapTo(HashSet()) { it.id }
                s.copy(
                    suggestions = s.suggestions + page.recipients.filter { it.id != meId && it.id !in known },
                    suggestionsDone = page.nextCursor == null,
                    suggestionsError = false,
                )
            }
        } catch (_: ApiError) {
            _ui.update { it.copy(suggestionsError = true, suggestionsDone = true) }
        }
    }

    /**
     * Filtering can leave a page nearly empty, and then the near-end trigger
     * never fires — keep loading until a screenful (12) shows or pages run out.
     */
    private suspend fun fillIfFilteredShort() {
        var guard = 0
        while (_ui.value.visibleSuggestions.size < 12 && cursor != null && !_ui.value.suggestionsError && guard++ < 10) {
            loadPage(first = false)
        }
    }

    fun onQueryChange(query: String) {
        _ui.update { it.copy(query = query) }
        scheduleSearch()
    }

    fun clearQuery() {
        searchJob?.cancel()
        searchJob = null
        _ui.update { it.copy(query = "", results = emptyList(), isSearching = false) }
    }

    private fun scheduleSearch() {
        searchJob?.cancel()
        val q = _ui.value.query.trim()
        if (q.isEmpty()) {
            _ui.update { it.copy(isSearching = false, results = emptyList()) }
            return
        }
        searchJob = viewModelScope.launch {
            delay(300)
            runSearch(q)
        }
    }

    private suspend fun runSearch(q: String) {
        _ui.update { it.copy(isSearching = true) }
        try {
            val users = userRepository.search(q, limit = 20)
            _ui.update { it.copy(results = users) }
        } catch (_: ApiError) {
            // best-effort
        } finally {
            _ui.update { it.copy(isSearching = false) }
        }
    }

    fun pick(userId: String, onOpenConversation: (String) -> Unit, onError: (String) -> Unit) {
        viewModelScope.launch {
            try {
                val id = messageRepository.findOrCreate(targetUserId = userId)
                onOpenConversation(id)
            } catch (e: ApiError) {
                onError(e.message ?: "Couldn't open conversation")
            } catch (_: Exception) {
                onError("Couldn't open conversation")
            }
        }
    }
}

/** Everyone the viewer already has a conversation with (requests in either direction included). */
internal fun chatPartners(conversations: List<Conversation>, meId: String): Set<String> =
    conversations.flatMapTo(HashSet()) { c -> c.participants.map { it.id }.filter { it != meId } }
