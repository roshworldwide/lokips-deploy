package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Hashtag search results — port of web `HashtagSearch`. Surfaces three tabs for
 * one query: Posts (by hashtag), AI Tools (tools matching the term), and People
 * (users relevant to the term). Posts read from the SSOT [FeedStore].
 */
@HiltViewModel
class HashtagFeedViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val userRepository: UserRepository,
    private val followRepository: FollowRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _ids = MutableStateFlow<List<String>>(emptyList())
    private val _postsLoading = MutableStateFlow(false)
    val postsLoading: StateFlow<Boolean> = _postsLoading.asStateFlow()

    private val _tools = MutableStateFlow<List<Tool>>(emptyList())
    val tools: StateFlow<List<Tool>> = _tools.asStateFlow()
    private val _toolsLoading = MutableStateFlow(false)
    val toolsLoading: StateFlow<Boolean> = _toolsLoading.asStateFlow()

    private val _people = MutableStateFlow<List<User>>(emptyList())
    val people: StateFlow<List<User>> = _people.asStateFlow()
    private val _peopleLoading = MutableStateFlow(false)
    val peopleLoading: StateFlow<Boolean> = _peopleLoading.asStateFlow()

    private val _followed = MutableStateFlow<Set<String>>(emptySet())
    val followed: StateFlow<Set<String>> = _followed.asStateFlow()

    /** Private accounts asked to follow and not yet answered — the button reads "Requested". */
    private val _requested = MutableStateFlow<Set<String>>(emptySet())
    val requested: StateFlow<Set<String>> = _requested.asStateFlow()

    val posts: StateFlow<List<Post>> =
        combine(feedStore.postsById, _ids) { byId, ids -> ids.mapNotNull { byId[it] } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var loadedTag: String? = null

    fun load(tag: String, force: Boolean = false) {
        val clean = tag.removePrefix("#").trim()
        if (clean.isEmpty()) return
        if (!force && loadedTag == clean) return
        loadedTag = clean
        _followed.value = sessionManager.user?.followingList?.toSet() ?: emptySet()
        _requested.value = emptySet()

        viewModelScope.launch {
            _postsLoading.value = true
            val fetched = runCatching { postRepository.postsByHashtag(clean) }.getOrDefault(emptyList())
            feedStore.cache(fetched)
            // Thread heads and standalone posts only — a continuation belongs to
            // its head's thread, not in the tag timeline on its own (issue 4).
            _ids.value = fetched.filterNot { it.isThreadContinuation }.map { it.id }
            _postsLoading.value = false
        }
        viewModelScope.launch {
            _toolsLoading.value = true
            _tools.value = runCatching { toolRepository.list(query = clean) }.getOrDefault(emptyList())
            _toolsLoading.value = false
        }
        viewModelScope.launch {
            _peopleLoading.value = true
            val selfId = sessionManager.user?.id
            _people.value = runCatching { userRepository.search(clean, 20) }
                .getOrDefault(emptyList())
                .filter { it.id != selfId }
            _peopleLoading.value = false
        }
    }

    /**
     * Follow, or undo a follow / request. Optimistic, then settled by the
     * server's answer — a private account only gets a request, shown as
     * "Requested" rather than a "Following" it isn't (Blank 67, P-k). The
     * repository records the result in the session for every other screen.
     */
    fun toggleFollow(user: User) {
        val id = user.id
        val followedBefore = _followed.value
        val requestedBefore = _requested.value
        val undo = id in followedBefore || id in requestedBefore
        if (undo) {
            _followed.value = followedBefore - id
            _requested.value = requestedBefore - id
        } else if (user.isPrivate == true || user.isLocked) {
            _requested.value = requestedBefore + id
        } else {
            _followed.value = followedBefore + id
        }
        viewModelScope.launch {
            runCatching {
                if (undo) followRepository.unfollow(id) else followRepository.follow(id)
            }.onSuccess { res ->
                _followed.value = if (res.isFollowing) _followed.value + id else _followed.value - id
                _requested.value = if (res.pending) _requested.value + id else _requested.value - id
            }.onFailure {
                _followed.value = if (id in followedBefore) _followed.value + id else _followed.value - id
                _requested.value = if (id in requestedBefore) _requested.value + id else _requested.value - id
            }
        }
    }
}
