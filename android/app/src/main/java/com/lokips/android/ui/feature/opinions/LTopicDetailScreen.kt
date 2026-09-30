package com.lokips.android.ui.feature.opinions

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.store.SessionManager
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

/** One L.Topic + its anonymous opinions. */
@HiltViewModel
class LTopicDetailViewModel @Inject constructor(
    private val repository: OpinionRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val topic: LTopic? = null,
        val opinions: List<Opinion> = emptyList(),
        val cursor: String? = null,
        val opinionId: String? = null,
        val posting: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    fun load(id: String) {
        viewModelScope.launch {
            runCatching { repository.topic(id) to repository.mine() }
                .onSuccess { (t, me) ->
                    _ui.update {
                        it.copy(topic = t.topic, opinions = t.opinions, cursor = t.nextCursor, opinionId = me.opinionId, error = null)
                    }
                }
                .onFailure { e -> _ui.update { it.copy(error = e.message ?: "Failed to load L.Topic") } }
        }
    }

    fun loadMore() {
        val topic = _ui.value.topic ?: return
        val cursor = _ui.value.cursor ?: return
        viewModelScope.launch {
            runCatching { repository.topic(topic.id, cursor) }
                .onSuccess { r -> _ui.update { it.copy(opinions = it.opinions + r.opinions, cursor = r.nextCursor) } }
        }
    }

    fun post(body: String, onResult: (String?) -> Unit) {
        val topic = _ui.value.topic ?: return
        _ui.update { it.copy(posting = true) }
        viewModelScope.launch {
            runCatching { repository.post(topic.id, body.trim()) }
                .onSuccess { o ->
                    _ui.update {
                        it.copy(
                            opinions = listOf(o) + it.opinions,
                            topic = it.topic?.copy(opinionsCount = it.topic.opinionsCount + 1),
                            posting = false,
                        )
                    }
                    onResult(null)
                }
                .onFailure { e ->
                    _ui.update { it.copy(posting = false) }
                    onResult(e.message ?: "Couldn't post your opinion")
                }
        }
    }

    fun delete(opinion: Opinion, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            runCatching { repository.delete(opinion.id) }
                .onSuccess {
                    _ui.update {
                        it.copy(
                            opinions = it.opinions.filterNot { o -> o.id == opinion.id },
                            topic = it.topic?.copy(opinionsCount = (it.topic.opinionsCount - 1).coerceAtLeast(0)),
                        )
                    }
                    onResult(null)
                }
                .onFailure { e -> onResult(e.message ?: "Couldn't delete") }
        }
    }

    fun report(opinion: Opinion, onResult: (String) -> Unit) {
        viewModelScope.launch {
            runCatching { repository.report(opinion.id, "inappropriate") }
                .onSuccess { onResult("Reported. Thanks for letting us know.") }
                .onFailure { e -> onResult(e.message ?: "Couldn't report") }
        }
    }

    fun deleteTopic(onDone: () -> Unit, onError: (String) -> Unit) {
        val topic = _ui.value.topic ?: return
        viewModelScope.launch {
            runCatching { repository.deleteTopic(topic.id) }
                .onSuccess { onDone() }
                .onFailure { e -> onError(e.message ?: "Couldn't delete") }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LTopicDetailScreen(
    topicId: String,
    onBack: () -> Unit,
    vm: LTopicDetailViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()
    var draft by remember { mutableStateOf("") }
    var topicMenu by remember { mutableStateOf(false) }
    LaunchedEffect(topicId) { vm.load(topicId) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text("L.Topic", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
            actions = {
                if (ui.topic != null && ui.topic?.creator?.id == vm.currentUserId) {
                    Box {
                        IconButton(onClick = { topicMenu = true }) {
                            Icon(Icons.Filled.MoreHoriz, "L.Topic options", tint = colors.ink)
                        }
                        DropdownMenu(expanded = topicMenu, onDismissRequest = { topicMenu = false }) {
                            DropdownMenuItem(
                                text = { Text("Delete L.Topic", color = colors.error) },
                                onClick = {
                                    topicMenu = false
                                    vm.deleteTopic(onDone = onBack, onError = { toast.show(it) })
                                },
                            )
                        }
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        val topic = ui.topic
        when {
            ui.error != null && topic == null -> Box(Modifier.fillMaxSize().padding(40.dp), Alignment.Center) {
                Text(ui.error.orEmpty(), style = LokipsType.sans(14), color = colors.error)
            }
            topic == null -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) {
                CircularProgressIndicator(color = colors.blue)
            }
            else -> LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item { LTopicCard(topic, onClick = null) }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedTextField(
                            value = draft,
                            onValueChange = { draft = it.take(1000) },
                            placeholder = { Text("Share your opinion") },
                            minLines = 2,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "Posting anonymously as ${ui.opinionId ?: "…"}",
                                style = LokipsType.sans(12),
                                color = colors.muted,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(
                                onClick = { vm.post(draft) { err -> if (err == null) draft = "" else toast.show(err) } },
                                enabled = draft.isNotBlank() && !ui.posting,
                            ) { Text("Post") }
                        }
                    }
                }
                if (ui.opinions.isEmpty()) {
                    item {
                        Text(
                            "No opinions yet. Be the first.",
                            style = LokipsType.sans(14),
                            color = colors.muted,
                            modifier = Modifier.fillMaxWidth().padding(24.dp),
                        )
                    }
                }
                items(ui.opinions, key = { it.id }) { o ->
                    OpinionRow(
                        opinion = o,
                        onDelete = { vm.delete(o) { err -> err?.let(toast::show) } },
                        onReport = { vm.report(o) { msg -> toast.show(msg) } },
                    )
                }
                if (ui.cursor != null) {
                    item {
                        TextButton(onClick = vm::loadMore, modifier = Modifier.fillMaxWidth()) {
                            Text("Show more", color = colors.blue)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OpinionRow(opinion: Opinion, onDelete: () -> Unit, onReport: () -> Unit) {
    val colors = LokipsTheme.colors
    val shape = RoundedCornerShape(16.dp)
    var menu by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxWidth().clip(shape).border(1.dp, colors.border, shape).padding(start = 14.dp, bottom = 14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                buildString {
                    append(opinion.opinionId)
                    if (opinion.isMine) append(" (you)")
                    append(" · ")
                    append(RelativeTime.short(opinion.createdAt))
                },
                style = LokipsType.sans(13, FontWeight.SemiBold),
                color = colors.ink,
                modifier = Modifier.weight(1f),
            )
            Box {
                IconButton(onClick = { menu = true }) { Icon(Icons.Filled.MoreHoriz, "Opinion options", tint = colors.muted) }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    if (opinion.isMine) {
                        DropdownMenuItem(text = { Text("Delete", color = colors.error) }, onClick = { menu = false; onDelete() })
                    } else {
                        DropdownMenuItem(text = { Text("Report") }, onClick = { menu = false; onReport() })
                    }
                }
            }
        }
        Text(opinion.body, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(end = 14.dp))
    }
}
