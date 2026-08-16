package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.MutedWords
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Social-home feed VM — reads from the SSOT [FeedStore]. The web home shows a
 * single "Social" feed (no For-You/Following sub-tabs), so we bind to FOR_YOU.
 *
 * Auto-update: the screen polls [pollForNewPosts] while RESUMED. Genuinely-new
 * posts by OTHER users are buffered in [newPostsCount] behind a "N new posts"
 * pill; [showNewPosts] prepends them. Polling never mutates the visible list,
 * so scroll position is never yanked.
 */
@HiltViewModel
class FeedViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val mutedWords: MutedWords,
    private val accountBlockStore: AccountBlockStore,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val kind = FeedKind.FOR_YOU

    /** Ordered, filtered (muted/blocked) posts for the tab — recomposes on any SSOT change. */
    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, feedStore.tab(kind)) { byId, tab ->
            tab.postIds.mapNotNull { byId[it] }
                .filter { !mutedWords.isMuted(it.content) && !accountBlockStore.isHidden(it.userId) }
                // Thread continuations belong on the thread's post page, not as
                // standalone feed rows (client 2026-08-18, issue 4). The server
                // now excludes them from feed reads, but cached pages fetched
                // before that fix may still carry them — drop them here too.
                .filter { it.threadId == null || it.isThreadHead }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val tabState: StateFlow<FeedStore.TabState> = feedStore.tab(kind)

    /** Posts found by the poll but not yet shown — newest first (server order). */
    private val pendingNew = MutableStateFlow<List<Post>>(emptyList())
    val newPostsCount: StateFlow<Int> =
        pendingNew.map { it.size }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    init {
        viewModelScope.launch { if (feedStore.posts(kind).isEmpty()) feedStore.refresh(kind) }
    }

    fun refresh() = viewModelScope.launch {
        feedStore.refresh(kind)
        // A full refresh already surfaced everything new — the pill would be stale.
        pendingNew.value = emptyList()
    }

    fun loadMore() = viewModelScope.launch { feedStore.loadMore(kind) }

    /**
     * One background poll of page 1. Buffers posts that are (a) not already in
     * the tab, (b) not the viewer's own, (c) not muted/blocked, (d) not already
     * buffered. No-op while the initial load/refresh is still settling.
     */
    suspend fun pollForNewPosts() {
        val tab = feedStore.tab(kind).value
        if (tab.isRefreshing || tab.postIds.isEmpty()) return
        val fresh = runCatching { feedStore.peekNewPosts(kind) }.getOrNull() ?: return
        if (fresh.isEmpty()) return
        val myId = sessionManager.user?.id
        val alreadyBuffered = pendingNew.value.map(Post::id).toSet()
        val newOnes = fresh.filter {
            it.userId != myId &&
                it.id !in alreadyBuffered &&
                !mutedWords.isMuted(it.content) &&
                !accountBlockStore.isHidden(it.userId)
        }
        if (newOnes.isEmpty()) return
        // Newer polls return newer posts — keep them ahead of the older buffer.
        pendingNew.update { newOnes + it }
    }

    /** Tap on the "N new posts" pill — prepend the buffer and clear it. */
    fun showNewPosts() {
        val pending = pendingNew.value
        if (pending.isEmpty()) return
        feedStore.prependAll(pending, kind)
        pendingNew.value = emptyList()
    }
}
