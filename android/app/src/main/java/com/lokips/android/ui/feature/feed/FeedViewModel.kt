package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.AppForegroundTracker
import com.lokips.android.core.common.MutedWords
import com.lokips.android.data.model.NewPostAuthor
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The "N new posts" pill: how many, and up to three of their authors' faces. */
data class NewPostsPill(val count: Int, val authors: List<NewPostAuthor>) {
    val label: String
        get() = when {
            count == 1 -> "1 new post"
            count > 99 -> "99+ new posts"
            else -> "$count new posts"
        }
}

/**
 * Social-home feed VM — reads from the SSOT [FeedStore]. The web home shows a
 * single "Social" feed (no For-You/Following sub-tabs), so we bind to FOR_YOU.
 *
 * "N new posts" (Blank 65 B2, like Twitter's): while the feed is on screen it
 * asks `GET /feed/new?since=<servedAt of the batch on screen>` straight away
 * and then every [NEW_POSTS_POLL_MS]. A count shows the pill; tapping it
 * refreshes with `since`, which puts those posts first, and scrolls to the top.
 * Checking never touches the list, so the scroll position is never yanked.
 *
 * Reopen (B3): when the app comes back from the background with the feed on
 * screen, the last feed stays up for [REOPEN_DELAY_MS], then a refresh runs
 * with the pull-to-refresh spinner showing for at least [REOPEN_MIN_SPINNER_MS],
 * and the new batch lands at the top. In-app navigation back never does this.
 *
 * The screen reports visibility through [onFeedVisible] / [onFeedHidden]
 * (its resume / pause) and scrolls to the top on [scrollToTop].
 */
@HiltViewModel
class FeedViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val postRepository: PostRepository,
    private val mutedWords: MutedWords,
    private val accountBlockStore: AccountBlockStore,
    private val foreground: AppForegroundTracker,
) : ViewModel() {

    private val kind = FeedKind.FOR_YOU

    /** Ordered, filtered (muted/blocked) posts for the tab — recomposes on any SSOT change. */
    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, feedStore.tab(kind)) { byId, tab ->
            tab.postIds.mapNotNull { byId[it] }
                .filter { !mutedWords.isMuted(it.content) && !accountBlockStore.isHidden(it.userId) }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val tabState: StateFlow<FeedStore.TabState> = feedStore.tab(kind)

    private val _newPosts = MutableStateFlow<NewPostsPill?>(null)
    val newPosts: StateFlow<NewPostsPill?> = _newPosts.asStateFlow()

    private val scrollToTopEvents = Channel<Unit>(Channel.CONFLATED)

    /** One event per fresh batch the list should show from its first post. */
    val scrollToTop: Flow<Unit> = scrollToTopEvents.receiveAsFlow()

    private var visible = false
    private var pollJob: Job? = null
    private var reopenJob: Job? = null
    /** True only while a reopen refresh is still waiting out its [REOPEN_DELAY_MS]. */
    private var reopenWaiting = false

    init {
        viewModelScope.launch { if (feedStore.posts(kind).isEmpty()) feedStore.refresh(kind) }
    }

    /** Pull-to-refresh and "Refresh Feed". Posts the pill announced come first. */
    fun refresh() {
        viewModelScope.launch { refreshBatch() }
    }

    fun loadMore() = viewModelScope.launch { feedStore.loadMore(kind) }

    /** The pill was tapped: the announced posts first, from the top. */
    fun showNewPosts() {
        if (_newPosts.value == null) return
        viewModelScope.launch { refreshBatch() }
    }

    /** The feed is on screen (resumed): check now, then every two minutes. */
    fun onFeedVisible() {
        visible = true
        val reopened = foreground.consumeReturn()
        if (reopened) scheduleReopenRefresh()
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            // Coming back to the app: the reopen refresh is about to replace
            // this batch, so a pill for it would only flash.
            if (!reopened) checkForNewPosts()
            while (isActive) {
                delay(NEW_POSTS_POLL_MS)
                checkForNewPosts()
            }
        }
    }

    /** The feed left the screen (paused): stop asking. */
    fun onFeedHidden() {
        visible = false
        pollJob?.cancel()
        pollJob = null
        // Left before the reopen refresh began — don't swap the batch behind them.
        if (reopenWaiting) {
            reopenJob?.cancel()
            reopenWaiting = false
        }
    }

    private fun scheduleReopenRefresh() {
        reopenJob?.cancel()
        reopenWaiting = true
        reopenJob = viewModelScope.launch {
            delay(REOPEN_DELAY_MS)
            reopenWaiting = false
            if (visible) refreshBatch(minVisibleMs = REOPEN_MIN_SPINNER_MS)
        }
    }

    /**
     * Fetch a new batch and show it from the top. While the pill is up, its
     * posts come first (`since`); the pill goes either way, since the new
     * batch is counted from afresh.
     */
    private suspend fun refreshBatch(minVisibleMs: Long = 0) {
        val tab = feedStore.tab(kind).value
        if (tab.isRefreshing) return
        val since = if (_newPosts.value != null) tab.servedAt else null
        _newPosts.value = null
        if (feedStore.refresh(kind, since = since, minVisibleMs = minVisibleMs)) {
            scrollToTopEvents.trySend(Unit)
        }
    }

    private suspend fun checkForNewPosts() {
        val tab = feedStore.tab(kind).value
        val since = tab.servedAt ?: return
        if (tab.isRefreshing) return
        val result = runCatching { postRepository.newPostsSince(since) }.getOrNull() ?: return
        // A refresh while this was in flight replaced the batch it counted against.
        val now = feedStore.tab(kind).value
        if (now.servedAt != since || now.isRefreshing) return
        _newPosts.value = if (result.count > 0) NewPostsPill(result.count, result.authors.take(3)) else null
    }

    companion object {
        const val NEW_POSTS_POLL_MS = 2 * 60_000L
        const val REOPEN_DELAY_MS = 500L
        const val REOPEN_MIN_SPINNER_MS = 800L
    }
}
