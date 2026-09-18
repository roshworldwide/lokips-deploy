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

@HiltViewModel
class FeedViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val mutedWords: MutedWords,
    private val accountBlockStore: AccountBlockStore,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val kind = FeedKind.FOR_YOU

    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, feedStore.tab(kind)) { byId, tab ->
            tab.postIds.mapNotNull { byId[it] }
                .filter { !mutedWords.isMuted(it.content) && !accountBlockStore.isHidden(it.userId) }
                .filter { it.threadId == null || it.isThreadHead }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val tabState: StateFlow<FeedStore.TabState> = feedStore.tab(kind)

    private val pendingNew = MutableStateFlow<List<Post>>(emptyList())
    val newPostsCount: StateFlow<Int> =
        pendingNew.map { it.size }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    init {
        viewModelScope.launch { if (feedStore.posts(kind).isEmpty()) feedStore.refresh(kind) }
    }

    fun refresh() = viewModelScope.launch {
        feedStore.refresh(kind)
        pendingNew.value = emptyList()
    }

    fun loadMore() = viewModelScope.launch { feedStore.loadMore(kind) }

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
        pendingNew.update { newOnes + it }
    }

    fun showNewPosts() {
        val pending = pendingNew.value
        if (pending.isEmpty()) return
        feedStore.prependAll(pending, kind)
        pendingNew.value = emptyList()
    }
}
