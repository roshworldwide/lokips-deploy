package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.MutedWords
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository.FeedKind
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Social-home feed VM — reads from the SSOT [FeedStore]. The web home shows a
 * single "Social" feed (no For-You/Following sub-tabs), so we bind to FOR_YOU.
 */
@HiltViewModel
class FeedViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val mutedWords: MutedWords,
    private val accountBlockStore: AccountBlockStore,
) : ViewModel() {

    private val kind = FeedKind.FOR_YOU

    /** Ordered, filtered (muted/blocked) posts for the tab — recomposes on any SSOT change. */
    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, feedStore.tab(kind)) { byId, tab ->
            tab.postIds.mapNotNull { byId[it] }
                .filter { !mutedWords.isMuted(it.content) && !accountBlockStore.isHidden(it.userId) }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val tabState: StateFlow<FeedStore.TabState> = feedStore.tab(kind)

    init {
        viewModelScope.launch { if (feedStore.posts(kind).isEmpty()) feedStore.refresh(kind) }
    }

    fun refresh() = viewModelScope.launch { feedStore.refresh(kind) }
    fun loadMore() = viewModelScope.launch { feedStore.loadMore(kind) }
}
