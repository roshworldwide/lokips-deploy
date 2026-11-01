package com.lokips.android.ui.feature.videos

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import com.lokips.android.core.navigation.VideosRoute
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.SubscriptionTier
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

/**
 * A runtime reel — backed by a real [Post] ([postId] set).
 * [video] is the playback URL; [thumbnail] is an optional poster.
 */
data class VideoReel(
    val id: String,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val authorAvatar: String?,
    val authorIsVerified: Boolean = false,
    val authorTier: SubscriptionTier = SubscriptionTier.FREE,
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

/**
 * Clips VM (the screen users know as "Clips"; the code keeps its Videos
 * names) — port of iOS `VideosView`. Loads real video posts from the Clips
 * stream and seeds them into the shared [FeedStore]. No demo/mock reels: an
 * empty result renders the (truthful) empty state once loading settles.
 */
@HiltViewModel
class VideosViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val followRepository: FollowRepository,
    private val feedStore: FeedStore,
    private val sessionManager: SessionManager,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    /** Post id the player opens on (a feed video or a Search clip tile), or null from the drawer / bottom bar. */
    private val startPostId: String? =
        runCatching { savedStateHandle.toRoute<VideosRoute>().startPostId }.getOrNull()

    data class UiState(
        val reels: List<VideoReel> = emptyList(),
        // Reels autoplay WITH sound; the rail's mute toggle is the opt-out.
        val muted: Boolean = false,
        val followed: Set<String> = emptySet(),
        /** Page the pager should start on — index of the tapped feed video. */
        val startIndex: Int = 0,
        /**
         * True until the first load settles. The screen must not render the
         * "No Clips Yet" empty state while this is set, otherwise it flashes
         * for the duration of the feed request on every entry.
         */
        val isLoading: Boolean = true,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    init { load() }

    /** Next page of the server's Videos stream; null once it has run out. */
    private var cursor: String? = null
    private var loadingMore = false

    /**
     * One page of the Videos stream (client spec 2026-09-30): unwatched videos
     * first in a random order, never the same account twice in a row (the
     * server spaces them, across pages too), then replays once nothing
     * unwatched is left. Continuous — see [loadMoreIfNeeded].
     */
    private suspend fun fetchPage(after: String?): List<VideoReel> {
        val page = runCatching {
            postRepository.feed(PostRepository.FeedKind.FOR_YOU, cursor = after, limit = 20, contentType = "video")
        }.getOrNull() ?: return emptyList()
        cursor = page.nextCursor
        return page.items.mapNotNull { p ->
            val url = p.heroMediaUrl ?: return@mapNotNull null
            // cache() (not prepend) — seeds the SSOT for engagement sync
            // WITHOUT reordering the feed tab, so the feed's scroll
            // position survives a round trip through the reels player.
            feedStore.cache(listOf(p))
            p.toReel(url)
        }
    }

    /** Continuous scrolling: fetch the next page once the viewer is 3 reels from the end. */
    fun loadMoreIfNeeded(currentPage: Int) {
        val size = _ui.value.reels.size
        if (loadingMore || cursor == null || size == 0 || currentPage < size - 3) return
        loadingMore = true
        viewModelScope.launch {
            val more = fetchPage(cursor)
            _ui.update { s ->
                val have = s.reels.map { it.id }.toSet()
                s.copy(reels = s.reels + more.filter { it.id !in have })
            }
            loadingMore = false
        }
    }

    private fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val loaded = fetchPage(null).toMutableList()

            // Opened on a particular clip (a feed video, a Search clip tile): it
            // plays first and the stream follows below it, so scrolling down
            // carries on exactly as in Clips. The tile's post is usually in the
            // shared store already; otherwise fetch it.
            if (startPostId != null) {
                val inPage = loaded.firstOrNull { it.postId == startPostId }
                val start = inPage ?: startReel(startPostId)
                if (start != null) {
                    loaded.removeAll { it.postId == startPostId }
                    loaded.add(0, start)
                }
            }

            // Pre-seed follow state for real authors the viewer already follows.
            val following = sessionManager.user?.followingList?.toSet().orEmpty()
            _ui.update { it.copy(reels = loaded, followed = following, startIndex = 0, isLoading = false) }
        }
    }

    /** The clip the player was opened on, from the shared store or the server; null if it isn't a playable video. */
    private suspend fun startReel(id: String): VideoReel? {
        val p = feedStore.post(id) ?: runCatching { postRepository.fetch(id) }.getOrNull() ?: return null
        val url = p.heroMediaUrl ?: return null
        if (p.mediaType != PostMediaType.VIDEO && !looksLikeVideo(url)) return null
        feedStore.cache(listOf(p))
        return p.toReel(url)
    }

    /** A reel whose file won't play leaves the list, so the pager shows the next clip instead of an error. */
    fun dropReel(reel: VideoReel) = _ui.update { s -> s.copy(reels = s.reels.filterNot { it.id == reel.id }) }

    fun toggleMute() = _ui.update { it.copy(muted = !it.muted) }

    /** Optimistic like; [onPostLike] forwards to the FeedStore for real posts. */
    fun toggleLike(reel: VideoReel, onPostLike: (String) -> Unit) {
        mutate(reel.id) { it.copy(liked = !it.liked, likes = it.likes + if (!it.liked) 1 else -1) }
        reel.postId?.let(onPostLike)
    }

    fun toggleRepost(reel: VideoReel, onPostRepost: (String) -> Unit) {
        mutate(reel.id) { it.copy(reposted = !it.reposted, reposts = it.reposts + if (!it.reposted) 1 else -1) }
        reel.postId?.let(onPostRepost)
    }

    /** Follow toggle — optimistic local flip, reconciled against the backend. */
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

/** Video by its file type, for posts that predate `mediaType` (same rule as the server's VIDEO_SQL). */
private fun looksLikeVideo(url: String): Boolean =
    Regex("""\.(mp4|mov|m4v|webm|avi)(\?|#|$)""", RegexOption.IGNORE_CASE).containsMatchIn(url)

private fun Post.toReel(url: String) = VideoReel(
    id = id,
    authorId = userId,
    authorName = authorName,
    authorHandle = authorHandle,
    authorAvatar = authorAvatar,
    authorIsVerified = authorIsVerified,
    authorTier = authorSubscriptionTier,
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

