package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ReplyRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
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
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val replies: List<Reply> = emptyList(),
        // Post load
        val notFound: Boolean = false,
        val loadError: String? = null,
        // Replies load
        val isLoadingReplies: Boolean = false,
        val isLoadingMoreReplies: Boolean = false,
        val hasMoreReplies: Boolean = false,
        val repliesCursor: String? = null,
        val repliesError: String? = null,
        val hasLoadedReplies: Boolean = false,
        // Composer
        val isSubmitting: Boolean = false,
        val pendingReplyIds: Set<String> = emptySet(),
        val failedReplyIds: Set<String> = emptySet(),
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
        fetchAll()
    }

    /** Retry the whole post fetch (used by the error/retry card). */
    fun retry() = fetchAll()

    private fun fetchAll() {
        val postId = _postId.value
        if (postId.isEmpty()) return
        _ui.update { it.copy(loadError = null, notFound = false) }
        viewModelScope.launch {
            if (feedStore.post(postId) == null) {
                val result = runCatching { postRepository.fetch(postId) }
                result.onSuccess {
                    _fallbackPost.value = it
                    feedStore.cache(listOf(it))
                }.onFailure { e ->
                    _ui.update {
                        it.copy(
                            notFound = e is ApiError.NotFound,
                            loadError = if (e is ApiError.NotFound) null else (e.message ?: "Failed to load post."),
                        )
                    }
                    return@launch
                }
            }
            loadReplies()
        }
    }

    private suspend fun loadReplies() {
        _ui.update { it.copy(isLoadingReplies = true, repliesError = null) }
        val result = runCatching { replyRepository.replies(_postId.value, cursor = null) }
        result.onSuccess { page ->
            _ui.update {
                it.copy(
                    replies = page.items,
                    repliesCursor = page.nextCursor,
                    hasMoreReplies = page.hasMore,
                    isLoadingReplies = false,
                    hasLoadedReplies = true,
                )
            }
        }.onFailure { e ->
            _ui.update {
                it.copy(
                    isLoadingReplies = false,
                    repliesError = e.message ?: "Failed to load comments.",
                )
            }
        }
    }

    fun retryReplies() {
        viewModelScope.launch { loadReplies() }
    }

    fun loadMoreReplies() {
        val st = _ui.value
        if (st.isLoadingMoreReplies || !st.hasMoreReplies) return
        val cursor = st.repliesCursor ?: return
        viewModelScope.launch {
            _ui.update { it.copy(isLoadingMoreReplies = true) }
            val result = runCatching { replyRepository.replies(_postId.value, cursor = cursor) }
            result.onSuccess { page ->
                _ui.update {
                    it.copy(
                        replies = it.replies + page.items,
                        repliesCursor = page.nextCursor,
                        hasMoreReplies = page.hasMore,
                        isLoadingMoreReplies = false,
                    )
                }
            }.onFailure {
                _ui.update { it.copy(isLoadingMoreReplies = false) }
            }
        }
    }

    /** Post a reply. Pass [parentReplyId] to thread it under another reply. */
    fun submitReply(text: String, parentReplyId: String? = null) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return
        val me = sessionManager.user
        val tempId = "temp-${System.currentTimeMillis()}"
        val optimistic = Reply(
            id = tempId,
            postId = _postId.value,
            parentReplyId = parentReplyId,
            userId = me?.id ?: "",
            authorName = me?.name ?: "You",
            authorHandle = me?.username ?: "you",
            authorAvatar = me?.avatar,
            content = trimmed,
            mentionedUsers = emptyList(),
            timestamp = "",
            createdAt = System.currentTimeMillis(),
            likes = 0,
            reposts = 0,
        )
        _ui.update {
            it.copy(
                replies = it.replies + optimistic,
                pendingReplyIds = it.pendingReplyIds + tempId,
                isSubmitting = true,
            )
        }
        viewModelScope.launch {
            val result = runCatching {
                replyRepository.create(_postId.value, CreateReplyPayload(content = trimmed, parentReplyId = parentReplyId))
            }
            result.onSuccess { created ->
                _ui.update { st ->
                    st.copy(
                        replies = st.replies.map { if (it.id == tempId) created else it },
                        pendingReplyIds = st.pendingReplyIds - tempId,
                        isSubmitting = false,
                    )
                }
            }.onFailure {
                _ui.update { st ->
                    st.copy(
                        pendingReplyIds = st.pendingReplyIds - tempId,
                        failedReplyIds = st.failedReplyIds + tempId,
                        isSubmitting = false,
                    )
                }
            }
        }
    }

    fun toggleReplyLike(replyId: String) {
        if (replyId.startsWith("temp-")) return
        val current = _ui.value.replies.find { it.id == replyId } ?: return
        val optimistic = current.copy(
            isLiked = !current.isLiked,
            likes = maxOf(0, current.likes + if (current.isLiked) -1 else 1),
        )
        _ui.update { st -> st.copy(replies = st.replies.map { if (it.id == replyId) optimistic else it }) }
        viewModelScope.launch {
            runCatching { replyRepository.toggleLike(replyId) }
                .onSuccess { isLiked ->
                    _ui.update { st ->
                        st.copy(replies = st.replies.map { if (it.id == replyId) it.copy(isLiked = isLiked) else it })
                    }
                }
                .onFailure {
                    _ui.update { st -> st.copy(replies = st.replies.map { if (it.id == replyId) current else it }) }
                }
        }
    }

    /** Toggle repost on a reply — backend-backed (`POST /replies/:id/repost`), optimistic. */
    fun toggleReplyRepost(replyId: String) {
        if (replyId.startsWith("temp-")) return
        val current = _ui.value.replies.find { it.id == replyId } ?: return
        val optimistic = current.copy(
            isReposted = !current.isReposted,
            reposts = maxOf(0, current.reposts + if (current.isReposted) -1 else 1),
        )
        _ui.update { st -> st.copy(replies = st.replies.map { if (it.id == replyId) optimistic else it }) }
        viewModelScope.launch {
            runCatching { replyRepository.toggleRepost(replyId) }
                .onSuccess { isReposted ->
                    _ui.update { st ->
                        st.copy(replies = st.replies.map { if (it.id == replyId) it.copy(isReposted = isReposted) else it })
                    }
                }
                .onFailure {
                    _ui.update { st -> st.copy(replies = st.replies.map { if (it.id == replyId) current else it }) }
                }
        }
    }

    /** Toggle save on a reply — backend-backed (`POST /replies/:id/save`, single toggle), optimistic. */
    fun toggleReplySave(replyId: String) {
        if (replyId.startsWith("temp-")) return
        val current = _ui.value.replies.find { it.id == replyId } ?: return
        val optimistic = current.copy(
            isSaved = !current.isSaved,
            saves = maxOf(0, current.saves + if (current.isSaved) -1 else 1),
        )
        _ui.update { st -> st.copy(replies = st.replies.map { if (it.id == replyId) optimistic else it }) }
        viewModelScope.launch {
            runCatching { replyRepository.toggleSave(replyId) }
                .onSuccess { isSaved ->
                    _ui.update { st ->
                        st.copy(replies = st.replies.map { if (it.id == replyId) it.copy(isSaved = isSaved) else it })
                    }
                }
                .onFailure {
                    _ui.update { st -> st.copy(replies = st.replies.map { if (it.id == replyId) current else it }) }
                }
        }
    }

    fun deleteReply(replyId: String) {
        val before = _ui.value.replies
        _ui.update { st -> st.copy(replies = st.replies.filterNot { it.id == replyId }) }
        if (replyId.startsWith("temp-")) return
        viewModelScope.launch {
            runCatching { replyRepository.delete(replyId) }
                .onFailure { _ui.update { st -> st.copy(replies = before) } }
        }
    }
}
