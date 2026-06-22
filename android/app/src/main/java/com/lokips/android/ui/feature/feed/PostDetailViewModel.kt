package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ReplyRepository
import com.lokips.android.store.FeedStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class PostDetailViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val postRepository: PostRepository,
    private val replyRepository: ReplyRepository,
) : ViewModel() {

    data class UiState(
        val replies: List<Reply> = emptyList(),
        val isLoadingReplies: Boolean = false,
        val isSubmitting: Boolean = false,
    )

    private val _postId = MutableStateFlow("")
    private val _fallbackPost = MutableStateFlow<Post?>(null)
    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    /** Reactively resolves the post from the SSOT, falling back to a one-off fetch. */
    val post: StateFlow<Post?> =
        combine(feedStore.postsById, _fallbackPost, _postId) { byId, fallback, id ->
            byId[id] ?: fallback
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun load(postId: String) {
        if (_postId.value == postId) return
        _postId.value = postId
        viewModelScope.launch {
            if (feedStore.post(postId) == null) {
                runCatching { postRepository.fetch(postId) }.getOrNull()?.let {
                    _fallbackPost.value = it
                    feedStore.cache(listOf(it))
                }
            }
            loadReplies()
        }
    }

    private suspend fun loadReplies() {
        _ui.update { it.copy(isLoadingReplies = true) }
        val page = runCatching { replyRepository.replies(_postId.value, cursor = null) }.getOrNull()
        _ui.update { it.copy(replies = page?.items ?: it.replies, isLoadingReplies = false) }
    }

    fun submitReply(text: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true) }
            val reply = runCatching {
                replyRepository.create(_postId.value, CreateReplyPayload(content = trimmed))
            }.getOrNull()
            _ui.update {
                it.copy(
                    isSubmitting = false,
                    replies = if (reply != null) it.replies + reply else it.replies,
                )
            }
        }
    }
}
