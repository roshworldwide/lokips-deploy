package com.lokips.android.ui.feature.feed

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.PostPoll
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ReplyRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.FeedStore
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

/**
 * Fire-and-forget actions for a single [PostCardView] — the X-style reply modal,
 * follow/unfollow the author, and change-who-can-reply. Shared across every card
 * in a destination (one instance per nav backstack entry); each call carries the
 * target ids so a shared instance is safe.
 *
 * Web parity: `MeatballMenu` (follow / reply-permission) and `XReplyModal`
 * (reply composer). Reading a post's replies happens on the post page
 * (PostDetailScreen), exactly as on web — this ViewModel only writes.
 */
@HiltViewModel
class PostCardActionsViewModel @Inject constructor(
    private val replyRepository: ReplyRepository,
    private val followRepository: FollowRepository,
    private val postRepository: PostRepository,
    private val blockRepository: BlockRepository,
    private val uploadRepository: UploadRepository,
    private val feedStore: FeedStore,
    @ApplicationContext private val appContext: Context,
) : ViewModel() {

    /**
     * One-shot client-facing copy for a rejected reply. The modal has already
     * closed by the time the request settles (web closes immediately too), so
     * the host card toasts this and calls [clearReplyError].
     */
    private val _replyError = MutableStateFlow<String?>(null)
    val replyError: StateFlow<String?> = _replyError.asStateFlow()

    fun clearReplyError() {
        _replyError.value = null
    }

    /**
     * Cast or move this account's poll vote and hand back the server's fresh
     * tally, or null if the call failed — the card keeps showing the tally it
     * had rather than inventing one, so a dropped request never displays a
     * vote that wasn't recorded.
     */
    suspend fun votePoll(postId: String, optionIndex: Int): PostPoll? =
        runCatching { postRepository.votePoll(postId, optionIndex) }.getOrNull()

    /**
     * Post a reply, plus any chained thread parts, from the X-style reply modal.
     *
     * Web parity (`UniversalPostActions.handleReplySubmit`): the first part
     * replies to the post; each further part replies to the one before it, so
     * the tree renders as a thread. The post's counter moves once per reply
     * that actually lands — a chain that dies half-way keeps the count honest
     * and reports the failure once, via [replyError].
     */
    fun submitReplyThread(postId: String, content: String, threadParts: List<String> = emptyList()) {
        val first = content.trim()
        if (first.isEmpty()) return
        val parts = threadParts.map { it.trim() }.filter { it.isNotEmpty() }
        viewModelScope.launch {
            var parentId: String? = null
            for (partContent in listOf(first) + parts) {
                val result = runCatching {
                    replyRepository.create(postId, CreateReplyPayload(content = partContent, parentReplyId = parentId))
                }
                val created = result.getOrElse { e ->
                    _replyError.value = e.userMessage("Your reply didn't go through. Please try again.")
                    return@launch
                }
                parentId = created.id
                feedStore.bumpComments(postId, 1)
            }
        }
    }

    // ── Reply attachments ────────────────────────────────────────────────
    // A reply can carry the same image / video / code snippet a post can; these
    // mirror PostDetailViewModel's pair (resize maths shared in ImageUpload).

    private val maxVideoBytes = 50L * 1024 * 1024

    /**
     * Downscale (≤2048px long edge, JPEG 85) + upload a reply image.
     * [onResult] gets (hosted url, error message) — exactly one is non-null.
     */
    fun uploadReplyImage(uri: Uri, onResult: (String?, String?) -> Unit) {
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { ImageUpload.resizeToJpegBytes(appContext, uri) }
            if (bytes == null) {
                onResult(null, "Couldn't read image")
                return@launch
            }
            runCatching { uploadRepository.upload(bytes, "image.jpg", "image/jpeg").url }.fold(
                onSuccess = { onResult(it, null) },
                onFailure = { onResult(null, it.userMessage("Upload failed")) },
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
                onFailure = { onResult(null, it.userMessage("Video upload failed.")) },
            )
        }
    }

    private fun readBytes(uri: Uri): ByteArray? =
        runCatching { appContext.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()

    /** Best-effort content length via the OpenableColumns.SIZE column; null if unknown. */
    private fun fileSize(uri: Uri): Long? = runCatching {
        appContext.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val idx = c.getColumnIndex(OpenableColumns.SIZE)
                if (idx >= 0 && !c.isNull(idx)) c.getLong(idx) else null
            } else null
        }
    }.getOrNull()

    /** Pin/unpin [postId] on my profile; [onResult] reports the resulting pinned state. */
    fun togglePin(postId: String, currentlyPinned: Boolean, onResult: (Boolean) -> Unit) {
        viewModelScope.launch {
            runCatching {
                if (currentlyPinned) postRepository.unpin(postId) else postRepository.pin(postId)
            }.onSuccess { onResult(!currentlyPinned) }.onFailure { onResult(currentlyPinned) }
        }
    }

    /** Report [postId] to the Lokips moderation team; [onResult] reports success. */
    fun reportPost(postId: String, reason: String, onResult: (Boolean) -> Unit) {
        viewModelScope.launch {
            val ok = runCatching { postRepository.report(postId, reason) }.isSuccess
            onResult(ok)
        }
    }

    /** Server-side mute of [userId] — the feed excludes muted authors on every device. */
    fun muteUser(userId: String) {
        viewModelScope.launch { runCatching { blockRepository.mute(userId) } }
    }

    /** Server-side block of [userId]. */
    fun blockUser(userId: String) {
        viewModelScope.launch { runCatching { blockRepository.block(userId) } }
    }

    /**
     * Follow / unfollow the post author. [onResult] gets the state the server
     * settled on — `following`, and `requested` when the author is private and
     * this only filed a request. [FollowRepository] has already written it into
     * the session, so every other card and profile agrees.
     */
    fun toggleFollow(
        userId: String,
        currentlyFollowing: Boolean,
        onResult: (following: Boolean, requested: Boolean, failed: Boolean) -> Unit,
    ) {
        viewModelScope.launch {
            runCatching {
                if (currentlyFollowing) followRepository.unfollow(userId) else followRepository.follow(userId)
            }
                .onSuccess { res -> onResult(res.isFollowing, res.pending, false) }
                .onFailure { onResult(currentlyFollowing, false, true) }
        }
    }

    /** Change who can reply to [postId] (owner only). */
    fun setReplyPermission(postId: String, permission: ReplyPermission) {
        viewModelScope.launch {
            runCatching { postRepository.update(postId, UpdatePostPayload(replyPermission = permission)) }
        }
    }
}
