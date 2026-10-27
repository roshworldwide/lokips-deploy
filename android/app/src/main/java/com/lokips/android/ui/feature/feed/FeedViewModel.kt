package com.lokips.android.ui.feature.feed

import android.os.SystemClock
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
 *
 * One feed per load: the server builds at most 20 posts the viewer hasn't seen
 * yet and there is no load-more. [refresh] (pull-to-refresh or the end-of-feed
 * button) swaps in a brand-new feed. Nothing is polled or appended behind the
 * user's back. Besides a refresh, the list only changes when the viewer comes
 * back to Social after more than 2 minutes away ([onShown]), as on iOS.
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

    /**
     * The screen came on screen: opened, back from another page, or the app
     * back in the foreground. After more than 2 minutes away that loads a new
     * feed, which the screen starts from the top like any refresh; a short trip
     * (opening a post) keeps the feed where it was. Elapsed realtime, so time
     * with the phone asleep counts as away.
     */
    fun onShown() {
        val due = feedStore.socialFeedShown(SystemClock.elapsedRealtime())
        if (due && !tabState.value.isRefreshing) refresh()
    }

    /** The screen went off screen: another page on top, or the app in the background. */
    fun onHidden() = feedStore.socialFeedHidden(SystemClock.elapsedRealtime())
}
