package com.lokips.android.ui.feature.opinions

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.components.DrawerAvatar
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class OpinionsTab { TOPICS, MINE }

/** Opinions page VM: everyone's L.Topics + the viewer's own "My opinions". */
@HiltViewModel
class OpinionsViewModel @Inject constructor(
    private val repository: OpinionRepository,
) : ViewModel() {

    data class UiState(
        val tab: OpinionsTab = OpinionsTab.TOPICS,
        val opinionId: String? = null,
        val topics: List<LTopic> = emptyList(),
        val topicsCursor: String? = null,
        val mine: List<Opinion> = emptyList(),
        val mineCursor: String? = null,
        val isLoading: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun selectTab(tab: OpinionsTab) = _ui.update { it.copy(tab = tab) }

    /** (Re)load both lists — called on entry, so returning from a topic refreshes counts. */
    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.topics.isEmpty() && it.mine.isEmpty(), error = null) }
            runCatching { repository.topics() to repository.mine() }
                .onSuccess { (t, m) ->
                    _ui.update {
                        it.copy(
                            topics = t.topics, topicsCursor = t.nextCursor,
                            mine = m.opinions, mineCursor = m.nextCursor, opinionId = m.opinionId,
                            isLoading = false,
                        )
                    }
                }
                .onFailure { e -> _ui.update { it.copy(isLoading = false, error = e.message ?: "Failed to load opinions") } }
        }
    }

    fun loadMore() {
        val s = _ui.value
        viewModelScope.launch {
            runCatching {
                if (s.tab == OpinionsTab.TOPICS && s.topicsCursor != null) {
                    val r = repository.topics(cursor = s.topicsCursor)
                    _ui.update { it.copy(topics = it.topics + r.topics, topicsCursor = r.nextCursor) }
                } else if (s.tab == OpinionsTab.MINE && s.mineCursor != null) {
                    val r = repository.mine(s.mineCursor)
                    _ui.update { it.copy(mine = it.mine + r.opinions, mineCursor = r.nextCursor) }
                }
            }
        }
    }

    fun create(title: String, body: String, onDone: (LTopic?, String?) -> Unit) {
        viewModelScope.launch {
            runCatching { repository.create(title.trim(), body.trim()) }
                .onSuccess { t ->
                    _ui.update { it.copy(topics = listOf(t) + it.topics) }
                    onDone(t, null)
                }
                .onFailure { e -> onDone(null, e.message ?: "Couldn't post the L.Topic") }
        }
    }
}

/**
 * Opinions — drawer destination (took Saved's slot; Saved moved under More).
 * L.Topics are public; opinions are anonymous and only ever listed together
 * on the viewer's own "My opinions" tab.
 */
@Composable
fun OpinionsScreen(
    onOpenTopic: (String) -> Unit,
    onOpenDrawer: () -> Unit,
    vm: OpinionsViewModel = hiltViewModel(),
) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    val toast = LocalToastController.current
    var creating by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { vm.load() }

    OpinionsContent(
        ui = ui,
        onOpenDrawer = onOpenDrawer,
        onNewTopic = { creating = true },
        onSelectTab = vm::selectTab,
        onOpenTopic = onOpenTopic,
        onLoadMore = vm::loadMore,
    )
    if (creating) {
        NewLTopicDialog(
            onDismiss = { creating = false },
            onSubmit = { title, body ->
                vm.create(title, body) { topic, error ->
                    if (topic != null) {
                        creating = false
                        onOpenTopic(topic.id)
                    } else {
                        toast.show(error ?: "Couldn't post the L.Topic")
                    }
                }
            },
        )
    }
}

/** Stateless body of [OpinionsScreen] — Roborazzi-renderable with a mock state. */
@Composable
internal fun OpinionsContent(
    ui: OpinionsViewModel.UiState,
    onOpenDrawer: () -> Unit,
    onNewTopic: () -> Unit,
    onSelectTab: (OpinionsTab) -> Unit,
    onOpenTopic: (String) -> Unit,
    onLoadMore: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp)) {
            DrawerAvatar(size = 30.dp, modifier = Modifier.align(Alignment.CenterStart).clickable { onOpenDrawer() })
            Text(
                "Opinions",
                style = LokipsType.sans(17, FontWeight.SemiBold),
                color = colors.ink,
                modifier = Modifier.align(Alignment.Center),
            )
            Icon(
                Icons.Filled.Add,
                contentDescription = "New L.Topic",
                tint = colors.ink,
                modifier = Modifier.align(Alignment.CenterEnd).clip(RoundedCornerShape(50)).clickable { onNewTopic() }.padding(4.dp),
            )
        }
        ui.opinionId?.let {
            Text(
                "Your Opinion ID: $it",
                style = LokipsType.sans(13, FontWeight.Medium),
                color = colors.muted,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
            )
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            TabLabel("L.Topics", ui.tab == OpinionsTab.TOPICS, Modifier.weight(1f)) { onSelectTab(OpinionsTab.TOPICS) }
            TabLabel("My opinions", ui.tab == OpinionsTab.MINE, Modifier.weight(1f)) { onSelectTab(OpinionsTab.MINE) }
        }
        HorizontalDivider(color = colors.border)

        when {
            ui.isLoading -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }
            ui.error != null -> Box(Modifier.fillMaxSize().padding(40.dp), Alignment.Center) {
                Text(ui.error, style = LokipsType.sans(14), color = colors.error)
            }
            ui.tab == OpinionsTab.TOPICS && ui.topics.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.ChatBubbleOutline,
                title = "No L.Topics yet",
                message = "Start one — others can share their opinions on it anonymously.",
                modifier = Modifier.padding(top = 32.dp),
            )
            ui.tab == OpinionsTab.MINE && ui.mine.isEmpty() -> EmptyStateView(
                icon = Icons.Outlined.ChatBubbleOutline,
                title = "No opinions yet",
                message = "Open an L.Topic and share your opinion. It's posted as ${ui.opinionId ?: "your Opinion ID"}, never your name.",
                modifier = Modifier.padding(top = 32.dp),
            )
            else -> LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (ui.tab == OpinionsTab.TOPICS) {
                    items(ui.topics, key = { it.id }) { t -> LTopicCard(t, onClick = { onOpenTopic(t.id) }) }
                } else {
                    items(ui.mine, key = { it.id }) { o -> MyOpinionRow(o) { onOpenTopic(o.topicId) } }
                }
                val hasMore = if (ui.tab == OpinionsTab.TOPICS) ui.topicsCursor != null else ui.mineCursor != null
                if (hasMore) {
                    item {
                        TextButton(onClick = onLoadMore, modifier = Modifier.fillMaxWidth()) {
                            Text("Show more", color = colors.blue)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MyOpinionRow(opinion: Opinion, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val shape = RoundedCornerShape(16.dp)
    Column(
        Modifier.fillMaxWidth().clip(shape).border(1.dp, colors.border, shape).clickable(onClick = onClick).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            "On: ${opinion.topic?.title.orEmpty()}",
            style = LokipsType.sans(13),
            color = colors.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(opinion.body, style = LokipsType.sans(15), color = colors.ink)
        Text(RelativeTime.short(opinion.createdAt), style = LokipsType.sans(12), color = colors.muted)
    }
}

@Composable
private fun TabLabel(title: String, isSelected: Boolean, modifier: Modifier, onClick: () -> Unit) {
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
private fun NewLTopicDialog(onDismiss: () -> Unit, onSubmit: (String, String) -> Unit) {
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New L.Topic") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Your name is shown on the L.Topic. Opinions on it stay anonymous.",
                    style = LokipsType.sans(13),
                    color = LokipsTheme.colors.muted,
                )
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it.take(140) },
                    placeholder = { Text("What should people weigh in on?") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it.take(1000) },
                    placeholder = { Text("Add context (optional)") },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onSubmit(title, body) }, enabled = title.isNotBlank()) { Text("Post") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
