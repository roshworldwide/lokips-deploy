package com.lokips.android.ui.feature.messages

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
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
        onPickUser = { user ->
            viewModel.pick(user, onOpenConversation) { msg ->
                toast.show(msg, Icons.Filled.Cancel, colors.error)
            }
        },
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
    onPickUser: (User) -> Unit,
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
                    modifier = Modifier.size(18.dp).clickable(remember { MutableInteractionSource() }, null) { onClearQuery() },
                )
            }
        }
        HorizontalDivider(color = colors.border)

        val trimmed = ui.query.trim()
        when {
            trimmed.isEmpty() ->
                EmptyStateView(
                    icon = Icons.Outlined.Group,
                    title = "Search Lokips",
                    message = "Find someone by name or @handle to start a conversation.",
                )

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
                    UserRow(user = user, onTap = { onPickUser(user) })
                }
            }
        }
    }
}

@Composable
private fun UserRow(user: User, onTap: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable { onTap() }
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            UserAvatar(user.name, user.avatar, size = 44.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(user.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    if (user.isVerified) VerifiedBadge(userType = user.type, size = 13.dp)
                    BotBadge(user.badgeLabel)
                }
                Text("@${user.username}", style = LokipsType.sans(13), color = colors.muted)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted)
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 70.dp))
    }
}

@HiltViewModel
class NewMessageViewModel @Inject constructor(
    private val userRepository: UserRepository,
    private val messageRepository: MessageRepository,
) : ViewModel() {

    data class UiState(
        val query: String = "",
        val results: List<User> = emptyList(),
        val isSearching: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private var searchJob: Job? = null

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

    fun pick(user: User, onOpenConversation: (String) -> Unit, onError: (String) -> Unit) {
        viewModelScope.launch {
            try {
                val id = messageRepository.findOrCreate(targetUserId = user.id)
                onOpenConversation(id)
            } catch (e: ApiError) {
                onError(e.message ?: "Couldn't open conversation")
            } catch (_: Exception) {
                onError("Couldn't open conversation")
            }
        }
    }
}
