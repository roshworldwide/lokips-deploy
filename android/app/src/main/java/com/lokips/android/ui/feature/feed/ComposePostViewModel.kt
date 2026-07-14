package com.lokips.android.ui.feature.feed

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.CreatePostPayload
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.UploadRepository
import com.lokips.android.store.FeedStore
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import javax.inject.Inject
import kotlin.math.min

/** Compose-post VM — port of iOS `ComposePostView` (image resize/upload + submit). */
@HiltViewModel
class ComposePostViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val postRepository: PostRepository,
    private val uploadRepository: UploadRepository,
    private val feedStore: FeedStore,
) : ViewModel() {

    val charLimit = 5000
    val maxThreadPosts = 9 // up to 10 total posts per thread (head + 9)

    /** An additional post chained onto the head — mirrors web `threadPosts`. */
    data class ThreadPost(val id: String, val content: String = "")

    data class UiState(
        val text: String = "",
        val replyPermission: ReplyPermission = ReplyPermission.EVERYONE,
        val attachedImageUri: Uri? = null,
        val uploadedImageUrl: String? = null,
        val uploadedVideoUrl: String? = null,
        val uploading: Boolean = false,
        val isSubmitting: Boolean = false,
        val error: String? = null,
        val threadPosts: List<ThreadPost> = emptyList(),
        val scheduledAt: Long? = null,
        val location: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun canSubmit(): Boolean = with(_ui.value) {
        text.length <= charLimit &&
            (text.trim().isNotEmpty() || uploadedImageUrl != null || uploadedVideoUrl != null) &&
            !uploading && !isSubmitting
    }

    fun setText(value: String) = _ui.update { it.copy(text = value) }
    fun appendText(value: String) = _ui.update { it.copy(text = it.text + value) }
    fun setReplyPermission(permission: ReplyPermission) = _ui.update { it.copy(replyPermission = permission) }
    fun removeImage() = _ui.update { it.copy(attachedImageUri = null, uploadedImageUrl = null) }

    // ── Thread posts (mirror InlinePostCreator add/remove/edit logic) ──
    fun addThreadPost() = _ui.update { s ->
        if (s.threadPosts.isEmpty() && s.text.isBlank()) return@update s
        if (s.threadPosts.isNotEmpty() && s.threadPosts.last().content.isBlank()) return@update s
        if (s.threadPosts.size >= maxThreadPosts) return@update s
        s.copy(threadPosts = s.threadPosts + ThreadPost(id = System.currentTimeMillis().toString()))
    }

    fun removeThreadPost(index: Int) = _ui.update { s ->
        s.copy(threadPosts = s.threadPosts.filterIndexed { i, _ -> i != index })
    }

    fun updateThreadPost(index: Int, value: String) = _ui.update { s ->
        s.copy(threadPosts = s.threadPosts.mapIndexed { i, p -> if (i == index) p.copy(content = value) else p })
    }

    // ── Schedule / location (client-only; backend has no schedule/location field) ──
    fun setScheduledAt(millis: Long?) = _ui.update { it.copy(scheduledAt = millis) }
    fun clearSchedule() = _ui.update { it.copy(scheduledAt = null) }
    fun setLocation(value: String?) = _ui.update { it.copy(location = value?.trim()?.takeIf { s -> s.isNotEmpty() }) }
    fun clearLocation() = _ui.update { it.copy(location = null) }

    fun pickImage(uri: Uri) {
        _ui.update { it.copy(attachedImageUri = uri, uploadedVideoUrl = null, uploading = true, error = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { resizeImageBytes(uri) }
            if (bytes == null) {
                _ui.update { it.copy(uploading = false, attachedImageUri = null, error = "Couldn't read image") }
                return@launch
            }
            val url = runCatching { uploadRepository.upload(bytes, "image.jpg", "image/jpeg").url }.getOrNull()
            _ui.update {
                if (url != null) it.copy(uploading = false, uploadedImageUrl = url)
                else it.copy(uploading = false, attachedImageUri = null, error = "Upload failed")
            }
        }
    }

    fun pickVideo(uri: Uri) {
        _ui.update { it.copy(uploading = true, error = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { readBytes(uri) }
            if (bytes == null) {
                _ui.update { it.copy(uploading = false, error = "Couldn't read video") }
                return@launch
            }
            val url = runCatching { uploadRepository.upload(bytes, "clip.mp4", "video/mp4").url }.getOrNull()
            _ui.update {
                if (url != null) it.copy(uploading = false, uploadedVideoUrl = url, attachedImageUri = null, uploadedImageUrl = null)
                else it.copy(uploading = false, error = "Upload failed")
            }
        }
    }

    fun submit(clubId: String? = null, onDone: () -> Unit) {
        if (!canSubmit()) return
        val s = _ui.value
        viewModelScope.launch {
            _ui.update { it.copy(isSubmitting = true, error = null) }
            val media = s.uploadedVideoUrl?.let { listOf(it) } ?: s.uploadedImageUrl?.let { listOf(it) }
            val mediaType = when {
                s.uploadedVideoUrl != null -> PostMediaType.VIDEO
                s.uploadedImageUrl != null -> PostMediaType.IMAGE
                else -> null
            }
            val threadContents = s.threadPosts.map { it.content.trim() }.filter { it.isNotEmpty() }
            val head = runCatching {
                postRepository.create(
                    CreatePostPayload(
                        content = s.text.trim(),
                        media = media,
                        mediaType = mediaType,
                        clubId = clubId,
                        replyPermission = s.replyPermission,
                        isThreadHead = if (threadContents.isNotEmpty()) true else null,
                    ),
                )
            }.getOrNull()
            if (head == null) {
                _ui.update { it.copy(isSubmitting = false, error = "Couldn't post") }
                return@launch
            }
            // Chain the remaining thread posts onto the head.
            val threadId = head.threadId ?: head.id
            var parentId = head.id
            for (content in threadContents) {
                val next = runCatching {
                    postRepository.create(
                        CreatePostPayload(
                            content = content,
                            clubId = clubId,
                            replyPermission = s.replyPermission,
                            threadId = threadId,
                            parentId = parentId,
                            isThreadHead = false,
                        ),
                    )
                }.getOrNull()
                if (next != null) parentId = next.id
            }
            // Club posts are filtered out of the main feeds (web/iOS parity) — don't prepend.
            if (clubId == null) feedStore.prepend(head)
            onDone()
        }
    }

    /** Decode → downscale to ≤2048px long edge → JPEG 85 (mirror of iOS uploadImage). */
    private fun resizeImageBytes(uri: Uri): ByteArray? {
        val original = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return null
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
        context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
}
