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
import com.lokips.android.store.ReplyThreadCounts
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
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
    private val threadCounts: ReplyThreadCounts,
    @ApplicationContext private val appContext: Context,
) : ViewModel() {

    // Keep in sync with the backend multipart fileSize cap (mirrors ComposePostViewModel).
    private val maxVideoBytes = 50L * 1024 * 1024

    private companion object {
        /** Author-timeline pages scanned when unrolling a thread. */
        const val MAX_THREAD_PAGES = 3
        const val THREAD_PAGE_SIZE = 50
    }

    data class UiState(
        val replies: List<Reply> = emptyList(),
        /**
         * The rest of the author's thread, in order, shown directly under the
         * post it continues. Empty for a standalone post.
         */
        val threadPosts: List<Post> = emptyList(),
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
    )

    private val _postId = MutableStateFlow("")
    /** Non-null when viewing a reply as a post: replies = its DIRECT children. */
    private var parentReplyId: String? = null
    private val _fallbackPost = MutableStateFlow<Post?>(null)
    private val _ui = MutableStateFlow(UiState())

    /**
     * `_ui` holds the raw server state; the exposed state overlays the resolved
     * WHOLE-THREAD reply counts on top of it. A reply counts everything below it
     * — not just its direct children — exactly like the post does
     * (client 2026-08-16, issue 9); see [ReplyThreadCounts].
     */
    val ui: StateFlow<UiState> =
        combine(_ui, threadCounts.totals) { state, totals ->
            if (totals.isEmpty()) state else state.copy(
                replies = state.replies.map { it.withThreadCount(totals) },
                focusedReply = state.focusedReply?.withThreadCount(totals),
                ancestors = state.ancestors.map { it.withThreadCount(totals) },
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState())

    private fun Reply.withThreadCount(totals: Map<String, Int>): Reply =
        totals[id]?.takeIf { it != repliesCount }?.let { copy(repliesCount = it) } ?: this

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
            var anchor = feedStore.post(postId)
            if (anchor == null) {
                val result = runCatching { postRepository.fetch(postId) }
                result.onSuccess {
                    anchor = it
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
            // Opening the post is seeing it — report it the way a feed card on
            // screen is reported, so the next feed doesn't serve it as unseen.
            feedStore.recordImpression(postId)
            // Unroll the thread alongside the replies rather than before them —
            // it's a separate request and replies shouldn't wait on it.
            anchor?.let { post -> viewModelScope.launch { loadThread(post) } }
            loadReplies()
        }
    }

    /**
     * Load the rest of [anchor]'s thread. A thread is stored as ordinary posts
     * chained by `parentId` under a shared `threadId`, and there is no endpoint
     * that returns one, so the parts are picked out of the author's own
     * timeline. Without this the post page showed the head alone and the
     * continuation looked lost (client 2026-08-16, issue 4).
     */
    private suspend fun loadThread(anchor: Post) {
        val key = anchor.threadKey ?: return
        val parts = collectThreadParts(anchor, key)
        val after = orderAfter(anchor, parts)
        if (after.isEmpty()) return
        feedStore.cache(after)
        // A slow unroll must not land on a post the screen has since left.
        _ui.update { if (_postId.value == anchor.id) it.copy(threadPosts = after) else it }
    }

    /**
     * Every post of thread [key] the author's timeline still shows. That
     * timeline is newest-first and each part of a thread is written at or after
     * its predecessor, so a page that has run older than [anchor] cannot hold
     * anything that follows it — which is the stopping rule here.
     */
    private suspend fun collectThreadParts(anchor: Post, key: String): List<Post> {
        val parts = mutableListOf<Post>()
        var cursor: String? = null
        var pages = 0
        while (pages < MAX_THREAD_PAGES) {
            val page = try {
                postRepository.postsByUser(anchor.userId, cursor, THREAD_PAGE_SIZE)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                break
            }
            parts += page.items.filter { it.threadKey == key && it.id != anchor.id }
            if (page.items.any { it.createdAt < anchor.createdAt }) break
            cursor = page.nextCursor ?: break
            pages++
        }
        return parts
    }

    /**
     * The parts that come AFTER [anchor], in thread order. Follows the
     * `parentId` chain; anything the chain misses (or all of it, if the backend
     * doesn't send `parentId`) falls back to creation order, which is the order
     * a thread was written in anyway.
     */
    private fun orderAfter(anchor: Post, parts: List<Post>): List<Post> {
        val ordered = mutableListOf<Post>()
        val seen = mutableSetOf(anchor.id)
        var current = anchor
        while (true) {
            val next = parts.firstOrNull { it.parentId == current.id && it.id !in seen } ?: break
            ordered += next
            seen += next.id
            current = next
        }
        val rest = parts
            .filter { it.id !in seen && it.createdAt >= anchor.createdAt }
            .sortedBy { it.createdAt }
        return ordered + rest
    }

    private suspend fun loadReplies() {
        _ui.update { it.copy(isLoadingReplies = true, repliesError = null) }
        // Reply-as-post view: fetch the focused reply itself so deep links work
        // even when it's nested levels below anything previously loaded.
        parentReplyId?.let { id ->
            runCatching { replyRepository.fetch(id) }
                .onSuccess { focused ->
                    _ui.update { it.copy(focusedReply = focused) }
                    threadCounts.resolve(_postId.value, focused)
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
                    chain.forEach { threadCounts.resolve(_postId.value, it) }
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
            threadCounts.resolve(_postId.value, page.items)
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
                threadCounts.resolve(_postId.value, page.items)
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
        // EVERY ancestor gains a reply, not just the direct parent: a reply
        // counts its whole thread the way the post does, so D's reply to C also
        // moves B's and A's counters (client 2026-08-16, issue 9). Previously
        // only the immediate parent moved, which is why a reply-to-a-reply never
        // showed up on the reply above it.
        val touched = ancestorChainOf(parentReplyId)
        if (touched.isNotEmpty()) {
            _ui.update { st -> st.applyCountDelta(touched, +1) }
            threadCounts.bump(touched, +1)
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
                    ).applyCountDelta(touched, -1)
                }
                threadCounts.bump(touched, -1)
                feedStore.bumpComments(_postId.value, -1)
            }
        }
    }

    /**
     * The replies whose counter a new child of [parentReplyId] moves: that reply
     * plus every ancestor of it that this screen currently holds — the focused
     * hero and the strip above it. A top-level reply ([parentReplyId] null) moves
     * none of them; only the post's own count changes.
     */
    private fun ancestorChainOf(parentReplyId: String?): Set<String> {
        if (parentReplyId == null) return emptySet()
        val st = _ui.value
        return buildSet {
            add(parentReplyId)
            this@PostDetailViewModel.parentReplyId?.let { add(it) }
            st.ancestors.forEach { add(it.id) }
        }
    }

    /** Move [delta] onto every reply in [ids], wherever it shows on this screen. */
    private fun UiState.applyCountDelta(ids: Set<String>, delta: Int): UiState {
        if (ids.isEmpty() || delta == 0) return this
        fun Reply.moved() =
            if (id in ids) copy(repliesCount = maxOf(0, repliesCount + delta)) else this
        return copy(
            replies = replies.map { it.moved() },
            focusedReply = focusedReply?.moved(),
            ancestors = ancestors.map { it.moved() },
        )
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
        // A deleted reply takes its own thread with it, so the containers above
        // it lose 1 + everything below it. Counting down as well as up keeps the
        // reply counters honest without a refetch.
        val containers = ancestorChainOf(this.parentReplyId)
        val lost = 1 + (threadCounts.totals.value[replyId] ?: 0)
        viewModelScope.launch {
            runCatching { replyRepository.delete(replyId) }
                .onSuccess {
                    _ui.update { st -> st.applyCountDelta(containers, -lost) }
                    threadCounts.bump(containers, -lost)
                    threadCounts.invalidate(listOf(replyId))
                    feedStore.bumpComments(_postId.value, -lost)
                }
                .onFailure { _ui.update { st -> st.copy(replies = before) } }
        }
    }
}
