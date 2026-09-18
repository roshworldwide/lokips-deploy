package com.lokips.android.ui.feature.videos

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import com.lokips.android.core.navigation.VideosRoute
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class VideoReel(
    val id: String,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String?,
    val video: String,
    val thumbnail: String? = null,
    val caption: String = "",
    val likes: Int,
    val reposts: Int,
    val comments: Int,
    val liked: Boolean,
    val reposted: Boolean,
    val postId: String?,
)

@HiltViewModel
class VideosViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val followRepository: FollowRepository,
    private val feedStore: FeedStore,
    private val sessionManager: SessionManager,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    private val startPostId: String? =
        runCatching { savedStateHandle.toRoute<VideosRoute>().startPostId }.getOrNull()

    data class UiState(
        val reels: List<VideoReel> = emptyList(),
        val muted: Boolean = false,
        val followed: Set<String> = emptySet(),
        val startIndex: Int = 0,
        val isLoading: Boolean = true,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    init { load() }

    private fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val loaded = mutableListOf<VideoReel>()
            val page = runCatching {
                postRepository.feed(PostRepository.FeedKind.FOR_YOU, cursor = null, limit = 20, contentType = "video")
            }.getOrNull()
            page?.items.orEmpty()
                .forEach { p ->
                    val url = p.heroMediaUrl ?: return@forEach
                    feedStore.cache(listOf(p))
                    loaded.add(p.toReel(url))
                }

            if (startPostId != null && loaded.none { it.postId == startPostId }) {
                val p = runCatching { postRepository.fetch(startPostId) }.getOrNull()
                val url = p?.heroMediaUrl
                if (p != null && url != null && p.mediaType == PostMediaType.VIDEO) {
                    feedStore.cache(listOf(p))
                    loaded.add(0, p.toReel(url))
                }
            }
            val startIndex = startPostId?.let { id -> loaded.indexOfFirst { it.postId == id } }
                ?.takeIf { it >= 0 } ?: 0

            val following = sessionManager.user?.followingList?.toSet().orEmpty()
            _ui.update { it.copy(reels = loaded, followed = following, startIndex = startIndex, isLoading = false) }
        }
    }

    fun toggleMute() = _ui.update { it.copy(muted = !it.muted) }

    fun toggleLike(reel: VideoReel, onPostLike: (String) -> Unit) {
        mutate(reel.id) { it.copy(liked = !it.liked, likes = it.likes + if (!it.liked) 1 else -1) }
        reel.postId?.let(onPostLike)
    }

    fun toggleRepost(reel: VideoReel, onPostRepost: (String) -> Unit) {
        mutate(reel.id) { it.copy(reposted = !it.reposted, reposts = it.reposts + if (!it.reposted) 1 else -1) }
        reel.postId?.let(onPostRepost)
    }

    fun toggleFollow(reel: VideoReel) {
        val wasFollowing = reel.authorId in _ui.value.followed
        _ui.update {
            val next = it.followed.toMutableSet()
            if (wasFollowing) next.remove(reel.authorId) else next.add(reel.authorId)
            it.copy(followed = next)
        }
        if (reel.postId != null) {
            viewModelScope.launch {
                runCatching {
                    if (wasFollowing) followRepository.unfollow(reel.authorId)
                    else followRepository.follow(reel.authorId)
                }
            }
        }
    }

    private fun mutate(id: String, transform: (VideoReel) -> VideoReel) {
        _ui.update { state ->
            val i = state.reels.indexOfFirst { it.id == id }
            if (i < 0) return@update state
            val updated = state.reels.toMutableList()
            updated[i] = transform(updated[i])
            state.copy(reels = updated)
        }
    }
}

private fun Post.toReel(url: String) = VideoReel(
    id = id,
    authorId = userId,
    authorName = authorName,
    authorHandle = authorHandle,
    authorAvatar = authorAvatar,
    video = url,
    thumbnail = null,
    caption = content,
    likes = likes,
    reposts = reposts,
    comments = comments,
    liked = isLiked,
    reposted = isReposted,
    postId = id,
)
