package com.lokips.android.ui.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.CreateReplyPayload
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.UpdatePostPayload
import com.lokips.android.data.repository.BlockRepository
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ReplyRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Fire-and-forget actions for a single [PostCardView] — reply composer submit,
 * follow/unfollow the author, and change-who-can-reply. Shared across every card
 * in a destination (one instance per nav backstack entry); each call carries the
 * target ids so a shared instance is safe.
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
) : ViewModel() {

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
