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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsIcons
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
 * "My Opinions" (iOS `MineView`): every opinion the viewer wrote, newest
 * first, each in a hairline card under the topic it's in — the topic's name
 * opens the thread on that opinion, "View all opinions" opens it at the top.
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

/** Stateless body of [MyOpinionsScreen] — renderable headlessly (screenshot tests) with a mock state. Light-only, like iOS. */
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
) = OpinionsLight {
    val colors = LokipsTheme.colors
    Column(Modifier.fillMaxSize().background(colors.background)) {
        OpinionsBar(
            leading = { BackButton(onBack) },
            title = { BarTitle("My Opinions") },
            // The viewer's own pseudonym, on the one screen only they can see.
            trailing = {
                ui.opinionId?.let { Text("My ID: $it", style = LokipsType.sans(11), color = colors.muted, maxLines = 1) }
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
            else -> LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item(key = "intro") {
                    Text("All your opinions across every topic.", style = LokipsType.sans(15), color = colors.muted)
                }
                if (ui.opinions.isEmpty()) {
                    item(key = "empty") { OpinionsNote("You haven't posted an opinion yet.", Modifier.padding(top = 40.dp)) }
                }
                items(ui.opinions, key = { it.id }) { opinion ->
                    val topic = opinion.topic ?: return@items
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .border(1.dp, colors.line, RoundedCornerShape(16.dp))
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            topic.name,
                            style = LokipsType.sans(17, FontWeight.SemiBold),
                            color = colors.blue,
                            modifier = Modifier.clickable(role = Role.Button) { onOpenTopic(topic.slug, opinion.id) },
                        )
                        Text(
                            topic.description,
                            style = LokipsType.sans(15, FontWeight.SemiBold),
                            color = colors.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        OpinionCard(
                            opinion = opinion,
                            onVote = { dir -> onVote(opinion.id, dir) },
                            onShare = { onShare(topic.slug, opinion) },
                            onToggleSave = { onToggleSave(opinion) },
                            onDelete = { onDelete(opinion) },
                            onReport = {},
                            showIdentity = false,
                        )
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                            OutlinePill("View all opinions") { onOpenTopic(topic.slug, null) }
                        }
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
