package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.FeedStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Posts for one hashtag — port of iOS `HashtagFeedView` (no cursor; one page). */
@HiltViewModel
class HashtagFeedViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val postRepository: PostRepository,
) : ViewModel() {

    private val _ids = MutableStateFlow<List<String>>(emptyList())
    private val _loading = MutableStateFlow(false)
    val isLoading: StateFlow<Boolean> = _loading.asStateFlow()

    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ids) { byId, ids -> ids.mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var loadedTag: String? = null

    fun load(tag: String, force: Boolean = false) {
        if (!force && loadedTag == tag) return
        loadedTag = tag
        viewModelScope.launch {
            _loading.value = true
            val fetched = runCatching { postRepository.postsByHashtag(tag) }.getOrDefault(emptyList())
            feedStore.cache(fetched)
            _ids.value = fetched.map { it.id }
            _loading.value = false
        }
    }
}
