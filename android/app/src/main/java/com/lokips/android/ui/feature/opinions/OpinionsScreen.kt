package com.lokips.android.ui.feature.opinions
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Opinions home VM: every L.Topic newest-first, plus the viewer's opinion ID for the compose sheet. */
@HiltViewModel
class OpinionsViewModel @Inject constructor(
    private val repository: OpinionRepository,
) : ViewModel() {

    data class UiState(
        val topics: List<LTopic> = emptyList(),
        val cursor: String? = null,
        val loaded: Boolean = false,
        val error: String? = null,
        val opinionId: String? = null,
        val composeFor: LTopic? = null,
        val posting: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    private val views = ViewBatcher(viewModelScope, repository) { counts ->
        _ui.update { s -> s.copy(topics = s.topics.map { t -> counts.topics[t.id]?.let { t.copy(views = it) } ?: t }) }
    }

    /** Called on every entry, so coming back from a thread refreshes the counts (and drops a deleted topic). */
    fun load() {
        viewModelScope.launch {
            runCatching { repository.topics() }
                .onSuccess { r -> _ui.update { it.copy(topics = r.topics, cursor = r.nextCursor, loaded = true, error = null) } }
                .onFailure { e ->
                    _ui.update { it.copy(loaded = true, error = if (it.topics.isEmpty()) e.userMessage("Couldn't load opinions.") else null) }
                }
            ensureOpinionId()
        }
    }

    private var fetchingOpinionId = false

    /** The viewer's anonymous opinion ID for the compose sheet; asked for again if an earlier try failed. */
    fun ensureOpinionId() {
        if (!_ui.value.opinionId.isNullOrBlank() || fetchingOpinionId) return
        fetchingOpinionId = true
        viewModelScope.launch {
            runCatching { repository.mine() }
                .onSuccess { m -> if (m.opinionId.isNotBlank()) _ui.update { it.copy(opinionId = m.opinionId) } }
            fetchingOpinionId = false
        }
    }

    fun loadMore() {
        val cursor = _ui.value.cursor ?: return
        viewModelScope.launch {
            runCatching { repository.topics(cursor = cursor) }.onSuccess { r ->
                _ui.update { s -> s.copy(topics = (s.topics + r.topics).distinctBy { it.id }, cursor = r.nextCursor) }
            }
        }
    }

    fun seen(topicId: String) = views.topic(topicId)

    fun toggleSave(topic: LTopic, onError: (String) -> Unit) {
        val next = !topic.isSaved
        setSaved(topic.id, next)
        viewModelScope.launch {
            runCatching { repository.saveTopic(topic.id, next) }.onFailure { e ->
                setSaved(topic.id, !next)
                onError(e.userMessage("Couldn't save the topic."))
            }
        }
    }

    private fun setSaved(id: String, saved: Boolean) =
        _ui.update { s -> s.copy(topics = s.topics.map { if (it.id == id) it.copy(isSaved = saved) else it }) }

    fun openCompose(topic: LTopic) = _ui.update { it.copy(composeFor = topic) }

    fun closeCompose() = _ui.update { it.copy(composeFor = null) }

    fun post(text: String, avatarSeed: String, onResult: (String) -> Unit) {
        val topic = _ui.value.composeFor ?: return
        _ui.update { it.copy(posting = true) }
        viewModelScope.launch {
            runCatching { repository.post(topic.id, text.trim(), avatarSeed) }
                .onSuccess {
                    _ui.update { s ->
                        s.copy(
                            posting = false,
                            composeFor = null,
                            topics = s.topics.map { if (it.id == topic.id) it.copy(opinionCount = it.opinionCount + 1) else it },
                        )
                    }
                    onResult("Opinion posted")
                }
                .onFailure { e ->
                    _ui.update { it.copy(posting = false) }
                    onResult(e.userMessage("Couldn't post your opinion."))
                }
        }
    }
}

/**
 * Opinions home (iOS `HomeView`) — the drawer destination that took Saved's
 * slot. Every L.Topic, newest first, as [TopicCard]s; "My Opinions" at the
 * top right and the blue "+" to start a topic.
 */
@Composable
fun OpinionsScreen(
    onOpenTopic: (LTopic) -> Unit,
    onOpenMine: () -> Unit,
    onCreateTopic: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenDrawer: () -> Unit,
    vm: OpinionsViewModel = hiltViewModel(),
) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    val copyLink = rememberCopyLink()
    LaunchedEffect(Unit) { vm.load() }

    OpinionsContent(
        ui = ui,
        onOpenDrawer = onOpenDrawer,
        onOpenMine = onOpenMine,
        onCreateTopic = onCreateTopic,
        onOpenTopic = onOpenTopic,
        onWrite = vm::openCompose,
        onShare = { copyLink(ShareLinks.opinionTopic(it.slug)) },
        onToggleSave = { vm.toggleSave(it) { msg -> toast.show(msg) } },
        onOpenProfile = onOpenProfile,
        onSeen = vm::seen,
        onLoadMore = vm::loadMore,
        onRetry = vm::load,
    )
    ui.composeFor?.let { topic ->
        ComposeOpinionDialog(
            topic = topic,
            opinionId = ui.opinionId,
            posting = ui.posting,
            onDismiss = vm::closeCompose,
            onPost = { text, seed -> vm.post(text, seed) { msg -> toast.show(msg) } },
            onNeedOpinionId = vm::ensureOpinionId,
        )
    }
}

/** Stateless body of [OpinionsScreen] — Roborazzi-renderable with a mock state. Light-only, like iOS. */
@Composable
internal fun OpinionsContent(
    ui: OpinionsViewModel.UiState,
    onOpenDrawer: () -> Unit,
    onOpenMine: () -> Unit,
    onCreateTopic: () -> Unit,
    onOpenTopic: (LTopic) -> Unit,
    onWrite: (LTopic) -> Unit,
    onShare: (LTopic) -> Unit,
    onToggleSave: (LTopic) -> Unit,
    onOpenProfile: (String) -> Unit,
    onSeen: (String) -> Unit,
    onLoadMore: () -> Unit,
    onRetry: () -> Unit = {},
) = OpinionsLight {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxSize().background(colors.background)) {
        Column(Modifier.fillMaxSize()) {
            OpinionsBar(
                // The drawer avatar every root screen has — the way back to Social.
                leading = { IconButton(onClick = onOpenDrawer) { DrawerAvatar() } },
                title = {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Opinions", style = LokipsType.sans(22, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                        Text(
                            "Opinions are anonymous, under your opinion ID.",
                            style = LokipsType.sans(12),
                            color = colors.muted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                trailing = {
                    Text(
                        "My Opinions",
                        style = LokipsType.sans(15, FontWeight.Bold),
                        color = colors.blue,
                        modifier = Modifier
                            .clip(LokipsShapes.pill)
                            .border(1.dp, colors.blue, LokipsShapes.pill)
                            .clickable(role = Role.Button, onClick = onOpenMine)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                },
            )
            when {
                !ui.loaded -> OpinionsLoading()
                ui.error != null -> EmptyStateView(
                    icon = LokipsIcons.Opinions,
                    title = ui.error,
                    actionLabel = "Try again",
                    onAction = onRetry,
                )
                ui.topics.isEmpty() -> OpinionsNote("No L.Topics yet.", Modifier.padding(top = 64.dp))
                else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
                    items(ui.topics, key = { it.id }) { topic ->
                        LaunchedEffect(topic.id) { onSeen(topic.id) }
                        TopicCard(
                            topic = topic,
                            onOpen = { onOpenTopic(topic) },
                            onWrite = { onWrite(topic) },
                            onShare = { onShare(topic) },
                            onToggleSave = { onToggleSave(topic) },
                            onOpenCreator = onOpenProfile,
                        )
                    }
                    if (ui.cursor != null) {
                        item(key = "more") {
                            LaunchedEffect(ui.cursor) { onLoadMore() }
                            Spacer(Modifier.height(40.dp))
                        }
                    }
                }
            }
        }
        // iOS's floating "+": a 56dp blue circle with a soft shadow, 20dp in from the corner.
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp)
                .shadow(6.dp, CircleShape)
                .size(56.dp)
                .clip(CircleShape)
                .background(colors.blue)
                .clickable(role = Role.Button, onClick = onCreateTopic),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, "Create a topic", tint = Color.White, modifier = Modifier.size(28.dp))
        }
    }
}
