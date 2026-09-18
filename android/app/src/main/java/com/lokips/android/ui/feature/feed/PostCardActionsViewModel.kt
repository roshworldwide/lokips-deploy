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

@HiltViewModel
class PostCardActionsViewModel @Inject constructor(
    private val replyRepository: ReplyRepository,
    private val followRepository: FollowRepository,
    private val postRepository: PostRepository,
    private val blockRepository: BlockRepository,
    private val uploadRepository: UploadRepository,
    @ApplicationContext private val appContext: Context,
) : ViewModel() {

    private val maxVideoBytes = 50L * 1024 * 1024

    fun togglePin(postId: String, currentlyPinned: Boolean, onResult: (Boolean) -> Unit) {
        viewModelScope.launch {
            runCatching {
                if (currentlyPinned) postRepository.unpin(postId) else postRepository.pin(postId)
            }.onSuccess { onResult(!currentlyPinned) }.onFailure { onResult(currentlyPinned) }
        }
    }

    fun reportPost(postId: String, reason: String, onResult: (Boolean) -> Unit) {
        viewModelScope.launch {
            val ok = runCatching { postRepository.report(postId, reason) }.isSuccess
            onResult(ok)
        }
    }

    fun muteUser(userId: String) {
        viewModelScope.launch { runCatching { blockRepository.mute(userId) } }
    }

    fun blockUser(userId: String) {
        viewModelScope.launch { runCatching { blockRepository.block(userId) } }
    }

    fun submitReply(postId: String, content: String, onResult: (Boolean) -> Unit) {
        val text = content.trim()
        if (text.isEmpty()) { onResult(false); return }
        viewModelScope.launch {
            val ok = runCatching { replyRepository.create(postId, CreateReplyPayload(content = text)) }.isSuccess
            onResult(ok)
        }
    }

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

    private fun fileSize(uri: Uri): Long? =
        runCatching {
            appContext.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (idx >= 0 && !c.isNull(idx)) c.getLong(idx) else null
                } else null
            }
        }.getOrNull()

    fun toggleFollow(userId: String, currentlyFollowing: Boolean, onResult: (Boolean) -> Unit) {
        viewModelScope.launch {
            runCatching {
                if (currentlyFollowing) followRepository.unfollow(userId) else followRepository.follow(userId)
            }.onSuccess { onResult(!currentlyFollowing) }.onFailure { onResult(currentlyFollowing) }
        }
    }

    fun setReplyPermission(postId: String, permission: ReplyPermission) {
        viewModelScope.launch {
            runCatching { postRepository.update(postId, UpdatePostPayload(replyPermission = permission)) }
        }
    }
}
