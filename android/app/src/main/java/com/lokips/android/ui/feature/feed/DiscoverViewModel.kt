package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/** "Who to follow" suggestions for the Social discover section — mirror of iOS SocialDiscoverSection. */
@HiltViewModel
class DiscoverViewModel @Inject constructor(
    private val userRepository: UserRepository,
    private val followRepository: FollowRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _suggested = MutableStateFlow<List<User>>(emptyList())
    val suggested: StateFlow<List<User>> = _suggested.asStateFlow()

    private val _followed = MutableStateFlow<Set<String>>(emptySet())
    val followed: StateFlow<Set<String>> = _followed.asStateFlow()

    /** Private accounts asked to follow and not yet answered — the button reads "Requested". */
    private val _requested = MutableStateFlow<Set<String>>(emptySet())
    val requested: StateFlow<Set<String>> = _requested.asStateFlow()

    private var loaded = false

    init { load() }

    private fun load() {
        if (loaded) return
        loaded = true
        viewModelScope.launch {
            val selfId = sessionManager.user?.id ?: ""
            val followingList = sessionManager.user?.followingList?.toSet() ?: emptySet()
            _followed.value = followingList
            // Real recommendations with a popular/random fallback, so the card
            // is never empty. This used to be `search("a")` — whoever happened
            // to have an "a" in their name (client 2026-08-10).
            val results = runCatching { userRepository.suggested(limit = 10) }.getOrDefault(emptyList())
            _suggested.value = results.filter { it.id != selfId && it.id !in followingList }.take(3)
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
