package com.lokips.android.ui.feature.opinions
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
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

/** Moves the viewer's single vote (toggle off, switch, or cast) — the optimistic half of POST /vote. */
internal fun Opinion.withVote(dir: String): Opinion {
    val next = if (myVote == dir) null else dir
    return copy(
        myVote = next,
        upvotes = upvotes - (if (myVote == "up") 1 else 0) + (if (next == "up") 1 else 0),
        downvotes = downvotes - (if (myVote == "down") 1 else 0) + (if (next == "down") 1 else 0),
    )
}

/** Thread order, as the server sorts it: best score, then more upvotes, then newest. */
internal val ThreadOrder: Comparator<Opinion> =
    compareByDescending<Opinion> { it.score }.thenByDescending { it.upvotes }.thenByDescending { it.createdAt }

/** One L.Topic and its anonymous opinions. */
@HiltViewModel
class LTopicDetailViewModel @Inject constructor(
    private val repository: OpinionRepository,
) : ViewModel() {

    data class UiState(
        val topic: LTopic? = null,
        val opinions: List<Opinion> = emptyList(),
        val cursor: String? = null,
        val missing: Boolean = false,
        val opinionId: String? = null,
        val composing: Boolean = false,
        val posting: Boolean = false,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()
    private var composeHandled = false

    private val views = ViewBatcher(viewModelScope, repository) { counts ->
        _ui.update { s ->
            s.copy(
                topic = s.topic?.let { t -> counts.topics[t.id]?.let { t.copy(views = it) } ?: t },
                opinions = s.opinions.map { o -> counts.opinions[o.id]?.let { o.copy(views = it) } ?: o },
            )
        }
    }

    fun load(slug: String, focus: String?, compose: Boolean) {
        viewModelScope.launch {
            runCatching { repository.topic(slug, focus = focus) }
                .onSuccess { r ->
                    // A shared /opinions/<slug>/<opinion> link: its opinion rides along even off the first page.
                    val list = (r.opinions + listOfNotNull(r.focus)).distinctBy { it.id }
                    // "Write opinion" on a profile card lands here with the sheet open — once, not on every return.
                    val openCompose = compose && !composeHandled
                    composeHandled = true
                    _ui.update {
                        it.copy(
                            topic = r.topic,
                            opinions = list.sortedWith(ThreadOrder),
                            cursor = r.nextCursor,
                            missing = false,
                            composing = it.composing || openCompose,
                        )
                    }
                    views.topic(r.topic.id)
                }
                .onFailure { _ui.update { it.copy(missing = true) } }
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
        val topic = _ui.value.topic ?: return
        val cursor = _ui.value.cursor ?: return
        viewModelScope.launch {
            runCatching { repository.topic(topic.id, cursor = cursor) }.onSuccess { r ->
                _ui.update { s ->
                    s.copy(opinions = (s.opinions + r.opinions).distinctBy { it.id }.sortedWith(ThreadOrder), cursor = r.nextCursor)
                }
            }
        }
    }

    fun seen(opinionId: String) = views.opinion(opinionId)

    /**
     * Votes on [id] — the tapped row's id, never a position. The current row is
     * read from state rather than a captured copy, so a quick second tap toggles
     * from what's on screen. The list re-ranks only on the server's answer, not
     * the optimistic one, so the row doesn't move out from under the finger.
     */
    fun vote(id: String, dir: String, onError: (String) -> Unit) {
        val before = _ui.value.opinions.firstOrNull { it.id == id } ?: return
        val optimistic = before.withVote(dir)
        replace(optimistic)
        viewModelScope.launch {
            runCatching { repository.vote(id, optimistic.myVote) }
                .onSuccess { fresh -> replace(fresh, rerank = true) }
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

    fun toggleSaveTopic(onError: (String) -> Unit) {
        val topic = _ui.value.topic ?: return
        _ui.update { it.copy(topic = topic.copy(isSaved = !topic.isSaved)) }
        viewModelScope.launch {
            runCatching { repository.saveTopic(topic.id, !topic.isSaved) }.onFailure { e ->
                _ui.update { it.copy(topic = topic) }
                onError(e.userMessage("Couldn't save the topic."))
            }
        }
    }

    fun delete(opinion: Opinion, onResult: (String) -> Unit) {
        viewModelScope.launch {
            runCatching { repository.delete(opinion.id) }
                .onSuccess {
                    _ui.update { s ->
                        s.copy(
                            opinions = s.opinions.filterNot { it.id == opinion.id },
                            topic = s.topic?.let { it.copy(opinionCount = (it.opinionCount - 1).coerceAtLeast(0)) },
                        )
                    }
                    onResult("Opinion deleted")
                }
                .onFailure { e -> onResult(e.userMessage("Couldn't delete the opinion.")) }
        }
    }

    /**
     * The creator deleting the topic, and every opinion in it (the server
     * checks it's theirs). [onDeleted] leaves the thread; lists that load once
     * per visit drop it via [deletedTopicIds], the rest refresh on return.
     */
    fun deleteTopic(onResult: (String) -> Unit, onDeleted: () -> Unit) {
        val topic = _ui.value.topic ?: return
        viewModelScope.launch {
            runCatching { repository.deleteTopic(topic.id) }
                .onSuccess {
                    deletedTopicIds += topic.id
                    onResult("Topic deleted")
                    onDeleted()
                }
                .onFailure { e -> onResult(e.userMessage("Couldn't delete the topic.")) }
        }
    }

    fun report(opinion: Opinion, onResult: (String) -> Unit) {
        viewModelScope.launch {
            runCatching { repository.report(opinion.id, "inappropriate") }
                .onSuccess { onResult("Reported. Thanks for letting us know.") }
                .onFailure { e -> onResult(e.userMessage("Couldn't report the opinion.")) }
        }
    }

    fun openCompose() = _ui.update { it.copy(composing = true) }

    fun closeCompose() = _ui.update { it.copy(composing = false) }

    fun post(text: String, avatarSeed: String, onResult: (String) -> Unit) {
        val topic = _ui.value.topic ?: return
        _ui.update { it.copy(posting = true) }
        viewModelScope.launch {
            runCatching { repository.post(topic.id, text.trim(), avatarSeed) }
                .onSuccess { o ->
                    _ui.update { s ->
                        s.copy(
                            posting = false,
                            composing = false,
                            opinions = listOf(o) + s.opinions,
                            topic = s.topic?.let { it.copy(opinionCount = it.opinionCount + 1) },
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

    private fun replace(opinion: Opinion, rerank: Boolean = false) =
        _ui.update { s ->
            val next = s.opinions.map { if (it.id == opinion.id) opinion else it }
            s.copy(opinions = if (rerank) next.sortedWith(ThreadOrder) else next)
        }
}

/**
 * An L.Topic's thread (iOS `ThreadView`): the topic's name and creator centred
 * in the bar, its description, counts, share and save, a full-width "Write
 * opinion", then the opinions best-first. [focusOpinionId] highlights and
 * scrolls to one opinion (shared links, and "My Opinions" → topic). The
 * creator gets a ⋯ in the bar to delete the topic.
 */
@Composable
fun LTopicDetailScreen(
    slug: String,
    focusOpinionId: String?,
    compose: Boolean,
    onBack: () -> Unit,
    onCreateTopic: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onDeleted: () -> Unit,
    vm: LTopicDetailViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val copyLink = rememberCopyLink()
    val ui by vm.ui.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()
    LaunchedEffect(slug, focusOpinionId) { vm.load(slug, focusOpinionId, compose) }

    val topic = ui.topic

    // Two header items (about, "Write opinion") sit above the opinions.
    LaunchedEffect(focusOpinionId, topic?.id) {
        if (focusOpinionId == null || topic == null) return@LaunchedEffect
        val index = ui.opinions.indexOfFirst { it.id == focusOpinionId }
        if (index >= 0) listState.scrollToItem(index + 2)
    }

    LTopicDetailContent(
        ui = ui,
        focusOpinionId = focusOpinionId,
        listState = listState,
        onBack = onBack,
        onCreateTopic = onCreateTopic,
        onOpenProfile = onOpenProfile,
        onShareTopic = { t -> copyLink(ShareLinks.opinionTopic(t.slug)) },
        onToggleSaveTopic = { vm.toggleSaveTopic { msg -> toast.show(msg) } },
        onWrite = vm::openCompose,
        onSeen = vm::seen,
        onVote = { id, dir -> vm.vote(id, dir) { msg -> toast.show(msg) } },
        onShare = { t, opinion -> copyLink(ShareLinks.opinion(t.slug, opinion.id)) },
        onToggleSave = { opinion -> vm.toggleSave(opinion) { msg -> toast.show(msg) } },
        onDelete = { opinion -> vm.delete(opinion) { msg -> toast.show(msg) } },
        onReport = { opinion -> vm.report(opinion) { msg -> toast.show(msg) } },
        onLoadMore = vm::loadMore,
        onDeleteTopic = { vm.deleteTopic(onResult = { msg -> toast.show(msg) }, onDeleted = onDeleted) },
    )

    if (ui.composing && topic != null) {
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

/** Stateless body of [LTopicDetailScreen] — renderable headlessly (screenshot tests) with a mock state. Light-only, like iOS. */
@Composable
internal fun LTopicDetailContent(
    ui: LTopicDetailViewModel.UiState,
    focusOpinionId: String?,
    listState: LazyListState,
    onBack: () -> Unit,
    onCreateTopic: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onShareTopic: (LTopic) -> Unit,
    onToggleSaveTopic: () -> Unit,
    onWrite: () -> Unit,
    onSeen: (String) -> Unit,
    onVote: (id: String, dir: String) -> Unit,
    onShare: (LTopic, Opinion) -> Unit,
    onToggleSave: (Opinion) -> Unit,
    onDelete: (Opinion) -> Unit,
    onReport: (Opinion) -> Unit,
    onLoadMore: () -> Unit,
    onDeleteTopic: () -> Unit = {},
) = OpinionsLight {
    val colors = LokipsTheme.colors
    // Already ranked by the VM on server counts; sorting here would rank on the optimistic ones.
    val sorted = ui.opinions
    val topic = ui.topic

    Column(Modifier.fillMaxSize().background(colors.background)) {
        OpinionsBar(
            leading = { BackButton(onBack) },
            title = { if (topic != null) TopicBarTitle(topic, onOpenProfile) },
            trailing = {
                // The reference bar's small filled ▲▼ pair (decorative), then "create a topic".
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(end = 4.dp).clearAndSetSemantics { },
                ) {
                    Icon(VoteIcons.UpFilled, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                    Icon(VoteIcons.DownFilled, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                }
                Icon(
                    Icons.Filled.Add,
                    "Create a topic",
                    tint = colors.blue,
                    modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onCreateTopic).padding(6.dp).size(24.dp),
                )
                if (topic != null && topic.isMine) TopicMenu(topic, onDeleteTopic)
            },
        )

        when {
            ui.missing -> EmptyStateView(
                icon = LokipsIcons.Opinions,
                title = "This topic is gone",
                actionLabel = "Back",
                onAction = onBack,
            )
            topic == null -> OpinionsLoading()
            else -> LazyColumn(
                Modifier.fillMaxSize(),
                state = listState,
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item(key = "about") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(topic.description, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(opinionsLabel(topic.opinionCount), style = LokipsType.sans(15), color = colors.muted)
                            ViewsLabel(topic.views)
                            ShareButton(colors.muted) { onShareTopic(topic) }
                            SaveButton(topic.isSaved, colors.ink, onToggleSaveTopic)
                        }
                    }
                }
                item(key = "write") {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(40.dp)
                            .clip(LokipsShapes.pill)
                            .background(colors.ink)
                            .clickable(role = Role.Button, onClick = onWrite),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Write opinion", style = LokipsType.sans(15, FontWeight.Bold), color = colors.background)
                    }
                }
                if (sorted.isEmpty()) {
                    item(key = "empty") { OpinionsNote("No opinions yet. Be the first.", Modifier.padding(vertical = 40.dp)) }
                }
                items(sorted, key = { it.id }) { opinion ->
                    LaunchedEffect(opinion.id) { onSeen(opinion.id) }
                    OpinionCard(
                        opinion = opinion,
                        onVote = { dir -> onVote(opinion.id, dir) },
                        onShare = { onShare(topic, opinion) },
                        onToggleSave = { onToggleSave(opinion) },
                        onDelete = { onDelete(opinion) },
                        onReport = { onReport(opinion) },
                        highlight = opinion.id == focusOpinionId,
                        // animateItem: a re-ranked row slides to its new place, so the eye can follow the vote.
                        modifier = Modifier.animateItem(),
                    )
                }
                if (ui.cursor != null) {
                    item(key = "more") {
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { OutlinePill("Show more", onLoadMore) }
                    }
                }
            }
        }
    }
}

/** iOS's principal item: the name (headline, blue) over "by (@creator)" (caption bold, blue; tap → their profile). */
@Composable
private fun TopicBarTitle(topic: LTopic, onOpenProfile: (String) -> Unit) {
    val colors = LokipsTheme.colors
    val handle = topic.creatorHandle
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(topic.name, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.blue, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (handle.isNotEmpty()) {
            Text(
                "by (@$handle)",
                style = LokipsType.sans(12, FontWeight.Bold),
                color = colors.blue,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clickable { onOpenProfile(handle) },
            )
        }
    }
}

/**
 * The creator's ⋯ — the feed post card's menu, with just "Delete topic".
 * Confirmed first: it takes every opinion in the topic with it.
 */
@Composable
private fun TopicMenu(topic: LTopic, onDelete: () -> Unit) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    var confirming by remember { mutableStateOf(false) }
    Box {
        Icon(
            Icons.Filled.MoreHoriz,
            "Topic options",
            tint = colors.blue,
            modifier = Modifier.clip(CircleShape).clickable(role = Role.Button) { open = true }.padding(6.dp).size(24.dp),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("Delete topic", color = colors.error) }, onClick = { open = false; confirming = true })
        }
    }
    if (confirming) {
        ConfirmDeleteDialog(
            title = "Delete ${topic.name}?",
            message = "The topic and every opinion in it are removed for everyone. This can't be undone.",
            onConfirm = { confirming = false; onDelete() },
            onDismiss = { confirming = false },
        )
    }
}
