package com.lokips.android.ui.feature.feed

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Reply
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ReplyRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import javax.inject.Inject
import kotlin.math.min

@HiltViewModel
class PostDetailViewModel @Inject constructor(
    val feedStore: FeedStore,
    private val postRepository: PostRepository,
    private val replyRepository: ReplyRepository,
    private val sessionManager: SessionManager,
    private val uploadRepository: UploadRepository,
    @ApplicationContext private val appContext: Context,
) : ViewModel() {

    // Keep in sync with the backend multipart fileSize cap (mirrors ComposePostViewModel).
    private val maxVideoBytes = 50L * 1024 * 1024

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
        /** Set when a reply is opened as its own post (X.com model). */
        val focusedReply: Reply? = null,
        /**
         * The conversation ABOVE the focused reply, oldest first — the chain of
         * ancestor replies between the root post and the focused one. The post
         * itself is rendered separately from [post].
         */
        val ancestors: List<Reply> = emptyList(),
        /**
         * Thread continuations BELOW the viewed post, in thread order (client
         * 2026-08-18, issue 4). For a thread head this is every continuation;
         * for a mid-thread post it's the rest of the thread after it. Empty for
         * non-thread posts and in the reply-as-post view. Rendered x.com-style
         * between the post header and the stats row.
         */
        val threadPosts: List<Post> = emptyList(),
    )

    private val _postId = MutableStateFlow("")
    /** Non-null when viewing a reply as a post: replies = its DIRECT children. */
    private var parentReplyId: String? = null
    private val _fallbackPost = MutableStateFlow<Post?>(null)
    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    /** Reactively resolves the post from the SSOT, falling back to a one-off fetch. */
    val post: StateFlow<Post?> =
        combine(feedStore.postsById, _fallbackPost, _postId) { byId, fallback, id ->
            byId[id] ?: fallback
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun load(postId: String, focusReplyId: String? = null) {
        if (_postId.value == postId && parentReplyId == focusReplyId) return
        _postId.value = postId
        parentReplyId = focusReplyId
        fetchAll()
    }

    /** Retry the whole post fetch (used by the error/retry card). */
    fun retry() = fetchAll()

    private fun fetchAll() {
        val postId = _postId.value
        if (postId.isEmpty()) return
        _ui.update { it.copy(loadError = null, notFound = false, threadPosts = emptyList()) }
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
            if (parentReplyId == null) loadThread(postId)
            loadReplies()
        }
    }

    /**
     * Fetch the full thread containing [postId] (client 2026-08-18, issue 4)
     * and keep the part BELOW the viewed post as [UiState.threadPosts].
     * Best-effort in parallel with the replies load: a non-thread post comes
     * back empty and a failure just renders the page without the thread.
     */
    private fun loadThread(postId: String) {
        viewModelScope.launch {
            val thread = runCatching { postRepository.postThread(postId) }.getOrDefault(emptyList())
            if (thread.isEmpty() || _postId.value != postId) return@launch
            // Warm the SSOT so tapping a segment opens instantly (cache only
            // touches postsById, never the feed tabs' id lists).
            feedStore.cache(thread)
            val index = thread.indexOfFirst { it.id == postId }
            // Viewing the head (the common case — feeds only surface heads) →
            // every continuation. Viewing a mid-thread segment → the rest of
            // the thread after it, x.com style.
            val segments = if (index >= 0) thread.drop(index + 1) else thread.drop(1)
            _ui.update { it.copy(threadPosts = segments) }
        }
    }

    private suspend fun loadReplies() {
        _ui.update { it.copy(isLoadingReplies = true, repliesError = null) }
        // Reply-as-post view: fetch the focused reply itself so deep links work
        // even when it's nested levels below anything previously loaded.
        parentReplyId?.let { id ->
            runCatching { replyRepository.fetch(id) }
                .onSuccess { focused ->
                    _ui.update { it.copy(focusedReply = focused) }
                    // Walk up the parent chain so the reply-as-post view can
                    // show the conversation that led here (X parity). Depth is
                    // small; a broken link just shortens the context.
                    val chain = ArrayDeque<Reply>()
                    var cursor = focused.parentReplyId
                    var guard = 0
                    while (cursor != null && guard < 20) {
                        guard++
                        val parent = runCatching { replyRepository.fetch(cursor!!) }.getOrNull() ?: break
                        chain.addFirst(parent)
                        cursor = parent.parentReplyId
                    }
                    _ui.update { it.copy(ancestors = chain.toList()) }
                }
        }
        if (parentReplyId == null) _ui.update { it.copy(focusedReply = null, ancestors = emptyList()) }
        val result = runCatching { replyRepository.replies(_postId.value, cursor = null, parent = parentReplyId) }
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
                    repliesError = e.message ?: "Failed to load replies.",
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
            val result = runCatching { replyRepository.replies(_postId.value, cursor = cursor, parent = parentReplyId) }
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
        // X.com model: this screen lists ONE level (children of `parentReplyId`,
        // or the post's direct replies). A reply belongs in the visible list only
        // when it targets this container; replying to some other reply instead
        // bumps that reply's own count on its row.
        val belongsHere = parentReplyId == this.parentReplyId
        _ui.update {
            it.copy(
                replies = if (belongsHere) it.replies + optimistic else it.replies,
                pendingReplyIds = if (belongsHere) it.pendingReplyIds + tempId else it.pendingReplyIds,
                isSubmitting = true,
            )
        }
        if (!belongsHere && parentReplyId != null) {
            _ui.update { st ->
                st.copy(replies = st.replies.map {
                    if (it.id == parentReplyId) it.copy(repliesCount = it.repliesCount + 1) else it
                })
            }
        }
        // Replying INSIDE a reply-as-post view: the hero's own counter moves.
        if (belongsHere && parentReplyId != null) {
            _ui.update { st ->
                st.copy(focusedReply = st.focusedReply?.let { f ->
                    if (f.id == parentReplyId) f.copy(repliesCount = f.repliesCount + 1) else f
                })
            }
        }
        // The POST counts every reply at any depth — move it immediately.
        feedStore.bumpComments(_postId.value, 1)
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
                        // Roll back the optimistic child-count bump.
                        replies = if (!belongsHere && parentReplyId != null) {
                            st.replies.map {
                                if (it.id == parentReplyId) it.copy(repliesCount = maxOf(0, it.repliesCount - 1)) else it
                            }
                        } else st.replies,
                        focusedReply = if (belongsHere && parentReplyId != null) {
                            st.focusedReply?.let { f ->
                                if (f.id == parentReplyId) f.copy(repliesCount = maxOf(0, f.repliesCount - 1)) else f
                            }
                        } else st.focusedReply,
                    )
                }
                feedStore.bumpComments(_postId.value, -1)
            }
        }
    }

    /**
     * A reply shows up in THREE places on this screen: the listed [replies],
     * the [UiState.focusedReply] hero when a reply is opened as a post, and the
     * [UiState.ancestors] strip above it. Every toggle below used to search and
     * rewrite `replies` alone, so tapping like on the HERO found nothing and
     * silently returned — the button did nothing at all (client 2026-08-05).
     */
    private fun findReply(replyId: String): Reply? =
        _ui.value.replies.find { it.id == replyId }
            ?: _ui.value.focusedReply?.takeIf { it.id == replyId }
            ?: _ui.value.ancestors.find { it.id == replyId }

    /** Apply [transform] to that reply wherever it appears on screen. */
    private fun updateReply(replyId: String, transform: (Reply) -> Reply) {
        _ui.update { st ->
            st.copy(
                replies = st.replies.map { if (it.id == replyId) transform(it) else it },
                focusedReply = st.focusedReply?.let { if (it.id == replyId) transform(it) else it },
                ancestors = st.ancestors.map { if (it.id == replyId) transform(it) else it },
            )
        }
    }

    fun toggleReplyLike(replyId: String) {
        if (replyId.startsWith("temp-")) return
        val current = findReply(replyId) ?: return
        updateReply(replyId) {
            it.copy(
                isLiked = !current.isLiked,
                likes = maxOf(0, current.likes + if (current.isLiked) -1 else 1),
            )
        }
        viewModelScope.launch {
            runCatching { replyRepository.toggleLike(replyId) }
                .onSuccess { isLiked -> updateReply(replyId) { it.copy(isLiked = isLiked) } }
                .onFailure { updateReply(replyId) { current } }
        }
    }

    /** Toggle repost on a reply — backend-backed (`POST /replies/:id/repost`), optimistic. */
    fun toggleReplyRepost(replyId: String) {
        if (replyId.startsWith("temp-")) return
        val current = findReply(replyId) ?: return
        updateReply(replyId) {
            it.copy(
                isReposted = !current.isReposted,
                reposts = maxOf(0, current.reposts + if (current.isReposted) -1 else 1),
            )
        }
        viewModelScope.launch {
            runCatching { replyRepository.toggleRepost(replyId) }
                .onSuccess { isReposted -> updateReply(replyId) { it.copy(isReposted = isReposted) } }
                .onFailure { updateReply(replyId) { current } }
        }
    }

    /** Toggle save on a reply — backend-backed (`POST /replies/:id/save`, single toggle), optimistic. */
    fun toggleReplySave(replyId: String) {
        if (replyId.startsWith("temp-")) return
        val current = findReply(replyId) ?: return
        updateReply(replyId) {
            it.copy(
                isSaved = !current.isSaved,
                saves = maxOf(0, current.saves + if (current.isSaved) -1 else 1),
            )
        }
        viewModelScope.launch {
            runCatching { replyRepository.toggleSave(replyId) }
                .onSuccess { isSaved -> updateReply(replyId) { it.copy(isSaved = isSaved) } }
                .onFailure { updateReply(replyId) { current } }
        }
    }

    // ── Reply attachments (mirror of ComposePostViewModel.pickImage/pickVideo) ──

    /**
     * Downscale (≤2048px long edge, JPEG 85) + upload a reply image.
     * [onResult] gets (hosted url, error message) — exactly one is non-null.
     */
    fun uploadReplyImage(uri: Uri, onResult: (String?, String?) -> Unit) {
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { resizeImageBytes(uri) }
            if (bytes == null) {
                onResult(null, "Couldn't read image")
                return@launch
            }
            runCatching { uploadRepository.upload(bytes, "image.jpg", "image/jpeg").url }.fold(
                onSuccess = { onResult(it, null) },
                onFailure = { onResult(null, (it as? ApiError)?.message ?: "Upload failed") },
            )
        }
    }

    /** 50MB pre-check + upload a reply video. Same callback contract as [uploadReplyImage]. */
    fun uploadReplyVideo(uri: Uri, onResult: (String?, String?) -> Unit) {
        viewModelScope.launch {
            val size = withContext(Dispatchers.IO) { fileSize(uri) }
            if (size != null && size > maxVideoBytes) {
                onResult(null, "Video is too large (max ${maxVideoBytes / (1024 * 1024)} MB).")
                return@launch
            }
            val bytes = withContext(Dispatchers.IO) { readBytes(uri) }
            if (bytes == null) {
                onResult(null, "Couldn't read video")
                return@launch
            }
            runCatching { uploadRepository.upload(bytes, "clip.mp4", "video/mp4").url }.fold(
                onSuccess = { onResult(it, null) },
                onFailure = { onResult(null, (it as? ApiError)?.message ?: "Video upload failed.") },
            )
        }
    }

    /** Decode → downscale to ≤2048px long edge → JPEG 85 (mirror of ComposePostViewModel). */
    private fun resizeImageBytes(uri: Uri): ByteArray? {
        val original = appContext.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return null
        val maxEdge = 2048
        val scale = min(1f, maxEdge.toFloat() / maxOf(original.width, original.height))
        val bitmap = if (scale < 1f) {
            Bitmap.createScaledBitmap(original, (original.width * scale).toInt(), (original.height * scale).toInt(), true)
        } else {
            original
        }
        return ByteArrayOutputStream().use { out ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
            out.toByteArray()
        }
    }

    private fun readBytes(uri: Uri): ByteArray? =
        appContext.contentResolver.openInputStream(uri)?.use { it.readBytes() }

    /** Best-effort content length via the OpenableColumns.SIZE column; null if unknown. */
    private fun fileSize(uri: Uri): Long? =
        runCatching {
            appContext.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (idx >= 0 && !c.isNull(idx)) c.getLong(idx) else null
                } else null
            }
        }.getOrNull()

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
