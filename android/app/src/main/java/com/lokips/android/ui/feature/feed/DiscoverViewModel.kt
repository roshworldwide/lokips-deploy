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

    fun toggleFollow(user: User) {
        val wasFollowing = user.id in _followed.value
        _followed.value = if (wasFollowing) _followed.value - user.id else _followed.value + user.id
        viewModelScope.launch {
            runCatching {
                if (wasFollowing) followRepository.unfollow(user.id) else followRepository.follow(user.id)
            }.onFailure {
                _followed.value = if (wasFollowing) _followed.value + user.id else _followed.value - user.id
            }
        }
    }
}
