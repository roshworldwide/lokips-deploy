package com.lokips.android.ui.feature.feed

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.common.ImageUpload
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ReplyRepository
import com.lokips.android.data.repository.UploadRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

/**
 * Fire-and-forget actions for a single [PostCardView] — reply composer submit
 * (incl. reply-attachment uploads), follow/unfollow the author, and
 * change-who-can-reply. Shared across every card in a destination (one instance
 * per nav backstack entry); each call carries the target ids so a shared
 * instance is safe.
 *
 * Web parity: `MeatballMenu` (follow / reply-permission) and `XReplyModal`
 * (comment composer).
 */
@HiltViewModel
class PostCardActionsViewModel @Inject constructor(
    private val replyRepository: ReplyRepository,
    private val followRepository: FollowRepository,
    private val postRepository: PostRepository,
    private val blockRepository: BlockRepository,
    private val uploadRepository: UploadRepository,
    @ApplicationContext private val appContext: Context,
) : ViewModel() {

    // Keep in sync with the backend multipart fileSize cap (mirrors ComposePostViewModel).
    private val maxVideoBytes = 50L * 1024 * 1024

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

    /** Post a top-level reply to [postId]; [onResult] reports success for a toast. */
    fun submitReply(postId: String, content: String, onResult: (Boolean) -> Unit) {
        val text = content.trim()
        if (text.isEmpty()) { onResult(false); return }
        viewModelScope.launch {
            val ok = runCatching { replyRepository.create(postId, CreateReplyPayload(content = text)) }.isSuccess
            onResult(ok)
        }
    }

    // ── Reply attachments (same contract as PostDetailViewModel's uploads) ──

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

    /** Follow / unfollow the post author; [onResult] reports the resulting state. */
    fun toggleFollow(userId: String, currentlyFollowing: Boolean, onResult: (Boolean) -> Unit) {
        viewModelScope.launch {
            runCatching {
                if (currentlyFollowing) followRepository.unfollow(userId) else followRepository.follow(userId)
            }.onSuccess { onResult(!currentlyFollowing) }.onFailure { onResult(currentlyFollowing) }
        }
    }

    /** Change who can reply to [postId] (owner only). */
    fun setReplyPermission(postId: String, permission: ReplyPermission) {
        viewModelScope.launch {
            runCatching { postRepository.update(postId, UpdatePostPayload(replyPermission = permission)) }
        }
    }
}
