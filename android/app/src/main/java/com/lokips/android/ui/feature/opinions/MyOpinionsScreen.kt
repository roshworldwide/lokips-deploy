package com.lokips.android.ui.feature.opinions
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.repository.OpinionRepository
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

/** "My Opinions" — the only place a user's (anonymous) opinions are listed together. */
@HiltViewModel
class MyOpinionsViewModel @Inject constructor(
    private val repository: OpinionRepository,
) : ViewModel() {

    data class UiState(
        val opinionId: String? = null,
        val opinions: List<Opinion> = emptyList(),
        val cursor: String? = null,
        val loaded: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            runCatching { repository.mine() }
                .onSuccess { r ->
                    _ui.update { UiState(opinionId = r.opinionId, opinions = r.opinions, cursor = r.nextCursor, loaded = true) }
                }
                .onFailure { e -> _ui.update { it.copy(loaded = true, error = e.userMessage("Couldn't load your opinions.")) } }
        }
    }

    fun loadMore() {
        val cursor = _ui.value.cursor ?: return
        viewModelScope.launch {
            runCatching { repository.mine(cursor) }.onSuccess { r ->
                _ui.update { s -> s.copy(opinions = (s.opinions + r.opinions).distinctBy { it.id }, cursor = r.nextCursor) }
            }
        }
    }

    /** Votes on [id], read from current state (see [LTopicDetailViewModel.vote]). */
    fun vote(id: String, dir: String, onError: (String) -> Unit) {
        val before = _ui.value.opinions.firstOrNull { it.id == id } ?: return
        val optimistic = before.withVote(dir)
        replace(optimistic)
        viewModelScope.launch {
            runCatching { repository.vote(id, optimistic.myVote) }
                // The vote response has no `topic`; keep ours so the card keeps its header.
                .onSuccess { fresh -> replace(fresh.copy(topic = before.topic)) }
                .onFailure { e ->
                    replace(before)
                    onError(e.userMessage("Couldn't save your vote."))
                }
        }
    }

    fun toggleSave(opinion: Opinion, onError: (String) -> Unit) {
        replace(opinion.copy(isSaved = !opinion.isSaved))
        viewModelScope.launch {
            runCatching { repository.save(opinion.id, !opinion.isSaved) }.onFailure { e ->
                replace(opinion)
                onError(e.userMessage("Couldn't save the opinion."))
            }
        }
    }

    fun delete(opinion: Opinion, onResult: (String) -> Unit) {
        viewModelScope.launch {
            runCatching { repository.delete(opinion.id) }
                .onSuccess {
                    _ui.update { s -> s.copy(opinions = s.opinions.filterNot { it.id == opinion.id }) }
                    onResult("Opinion deleted")
                }
                .onFailure { e -> onResult(e.userMessage("Couldn't delete the opinion.")) }
        }
    }

    private fun replace(opinion: Opinion) =
        _ui.update { s -> s.copy(opinions = s.opinions.map { if (it.id == opinion.id) opinion else it }) }
}

/**
 * "My Opinions": every opinion the viewer wrote, newest first, each under the
 * topic it's in (tap → the thread, on that opinion).
 */
@Composable
fun MyOpinionsScreen(
    onBack: () -> Unit,
    onOpenTopic: (slug: String, focusOpinionId: String?) -> Unit,
    vm: MyOpinionsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val copyLink = rememberCopyLink()
    val ui by vm.ui.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { vm.load() }

    MyOpinionsContent(
        ui = ui,
        onBack = onBack,
        onOpenTopic = onOpenTopic,
        onVote = { id, dir -> vm.vote(id, dir) { msg -> toast.show(msg) } },
        onShare = { slug, opinion -> copyLink(ShareLinks.opinion(slug, opinion.id)) },
        onToggleSave = { opinion -> vm.toggleSave(opinion) { msg -> toast.show(msg) } },
        onDelete = { opinion -> vm.delete(opinion) { msg -> toast.show(msg) } },
        onLoadMore = vm::loadMore,
        onRetry = vm::load,
    )
}

/** Stateless body of [MyOpinionsScreen] — renderable headlessly (screenshot tests) with a mock state. */
@Composable
internal fun MyOpinionsContent(
    ui: MyOpinionsViewModel.UiState,
    onBack: () -> Unit,
    onOpenTopic: (slug: String, focusOpinionId: String?) -> Unit,
    onVote: (id: String, dir: String) -> Unit,
    onShare: (slug: String, Opinion) -> Unit,
    onToggleSave: (Opinion) -> Unit,
    onDelete: (Opinion) -> Unit,
    onLoadMore: () -> Unit,
    onRetry: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        OpinionsTopBar(
            title = { BarTitle("My Opinions", ui.opinionId?.let { "You appear as $it" }) },
            navigationIcon = {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
            },
        )
        when {
            !ui.loaded -> OpinionsLoading()
            ui.error != null && ui.opinions.isEmpty() -> EmptyStateView(
                icon = LokipsIcons.Opinions,
                title = ui.error.orEmpty(),
                actionLabel = "Try again",
                onAction = onRetry,
            )
            ui.opinions.isEmpty() -> EmptyStateView(
                icon = LokipsIcons.Opinions,
                title = "You haven't posted an opinion yet",
                message = "Every opinion you write, on any topic, shows up here. Only you can see this list.",
            )
            else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                items(ui.opinions, key = { it.id }) { opinion ->
                    val topic = opinion.topic ?: return@items
                    Column(Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onOpenTopic(topic.slug, opinion.id) }
                                .padding(start = 12.dp, end = 6.dp, top = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            // OpinionTopicRef carries no logo — the letter mark stands in.
                            TopicMark(topic.name, logo = null, size = 20.dp)
                            Text(
                                topic.name,
                                style = LokipsType.sans(14, FontWeight.SemiBold),
                                color = colors.blue,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                "View all opinions",
                                style = LokipsType.sans(13, FontWeight.SemiBold),
                                color = colors.blue,
                                modifier = Modifier
                                    .clip(LokipsShapes.pill)
                                    .clickable { onOpenTopic(topic.slug, null) }
                                    .padding(horizontal = 6.dp, vertical = 4.dp),
                            )
                        }
                        OpinionCard(
                            opinion = opinion,
                            onVote = { dir -> onVote(opinion.id, dir) },
                            onShare = { onShare(topic.slug, opinion) },
                            onToggleSave = { onToggleSave(opinion) },
                            onDelete = { onDelete(opinion) },
                            onReport = {},
                            showIdentity = false,
                        )
                        HorizontalDivider(color = colors.border)
                    }
                }
                if (ui.cursor != null) {
                    item(key = "more") {
                        LaunchedEffect(ui.cursor) { onLoadMore() }
                        Spacer(Modifier.size(40.dp))
                    }
                }
            }
        }
    }
}
