package com.lokips.android.ui.feature.videos

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import com.lokips.android.core.navigation.VideosRoute
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.MediaDimensions
import com.lokips.android.data.model.Post
import com.lokips.android.data.repository.FollowRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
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
    val video: String,
    val thumbnail: String? = null,
    val caption: String = "",
    val likes: Int,
    val reposts: Int,
    val comments: Int,
    val liked: Boolean,
    val reposted: Boolean,
    val postId: String?,
    /** The clip's size from the post's `mediaMeta`, when known — shapes the Send preview. */
    val size: MediaDimensions? = null,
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
        /** Private authors the viewer has asked to follow — the pill reads "Requested". */
        val requested: Set<String> = emptySet(),
        /**
         * Opened on a particular clip (a shared clip in a chat, a feed video)
         * that can't be fetched — deleted, its author gone or blocked. The
         * screen says "This post is no longer available" instead of quietly
         * starting the stream on some other clip (Blank 67, P-j).
         */
        val startUnavailable: Boolean = false,
        /**
         * Opened on a particular clip that couldn't be loaded for a reason
         * that ISN'T the clip being gone — offline, a server error. Said as
         * such ("You're offline…"), never as "no longer available", and
         * still no other clip plays in its place.
         */
        val startError: String? = null,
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
            // Opened on a particular clip (a shared clip, a feed video, a Search
            // clip tile): it plays first and the stream follows below it, so
            // scrolling down carries on exactly as in Clips. The clip and the
            // first page are fetched TOGETHER — fetching the clip only after
            // the page made a shared clip wait out two round trips.
            val startId = startPostId
            val start = startId?.let { id -> async { startReel(id) } }
            val loaded = fetchPage(null).toMutableList()

            if (startId != null && start != null) {
                val result = loaded.firstOrNull { it.postId == startId }?.let { StartClip.Ready(it) } ?: start.await()
                when (result) {
                    is StartClip.Ready -> {
                        loaded.removeAll { it.postId == startId }
                        loaded.add(0, result.reel)
                    }
                    // Gone, or not a clip: say so. Playing the stream instead
                    // would look like the share opened the wrong video.
                    StartClip.Gone -> {
                        _ui.update { it.copy(reels = emptyList(), startUnavailable = true, isLoading = false) }
                        return@launch
                    }
                    is StartClip.Failed -> {
                        _ui.update { it.copy(reels = emptyList(), startError = result.message, isLoading = false) }
                        return@launch
                    }
                }
            }

            // Pre-seed follow state for real authors the viewer already follows.
            val following = sessionManager.user?.followingList?.toSet().orEmpty()
            _ui.update { it.copy(reels = loaded, followed = following, startIndex = 0, isLoading = false) }
        }
    }

    /** What became of the clip the player was opened on. */
    private sealed interface StartClip {
        data class Ready(val reel: VideoReel) : StartClip
        /** Deleted, hidden from this viewer, or not a video at all. */
        data object Gone : StartClip
        /** Couldn't be loaded right now — [message] says why. */
        data class Failed(val message: String) : StartClip
    }

    /** The clip the player was opened on, from the shared store or the server. */
    private suspend fun startReel(id: String): StartClip {
        val p = feedStore.post(id) ?: try {
            postRepository.fetch(id)
        } catch (e: CancellationException) {
            throw e
        } catch (_: ApiError.NotFound) {
            return StartClip.Gone
        } catch (_: ApiError.Forbidden) {
            return StartClip.Gone
        } catch (e: Exception) {
            return StartClip.Failed(e.userMessage("Couldn't load this clip. Please try again."))
        }
        val url = p.heroMediaUrl ?: return StartClip.Gone
        if (!p.isVideo) return StartClip.Gone
        feedStore.cache(listOf(p))
        return StartClip.Ready(p.toReel(url))
    }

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

    /**
     * Follow toggle — optimistic, then settled by the server's answer: a
     * private author only gets a request ("Requested"), and a failure puts the
     * pill back. [FollowRepository] records the result in the session, so the
     * author's profile and post menus agree (Blank 67, B7). Tapping
     * "Following" or "Requested" undoes it.
     */
    fun toggleFollow(reel: VideoReel) {
        val id = reel.authorId
        val undo = id in _ui.value.followed || id in _ui.value.requested
        val before = _ui.value
        _ui.update {
            if (undo) it.copy(followed = it.followed - id, requested = it.requested - id)
            else it.copy(followed = it.followed + id)
        }
        if (reel.postId == null) return
        viewModelScope.launch {
            runCatching { if (undo) followRepository.unfollow(id) else followRepository.follow(id) }
                .onSuccess { res ->
                    _ui.update {
                        it.copy(
                            followed = if (res.isFollowing) it.followed + id else it.followed - id,
                            requested = if (res.pending) it.requested + id else it.requested - id,
                        )
                    }
                }
                .onFailure {
                    _ui.update {
                        it.copy(
                            followed = if (id in before.followed) it.followed + id else it.followed - id,
                            requested = if (id in before.requested) it.requested + id else it.requested - id,
                        )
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
    size = mediaMeta.firstOrNull()?.takeIf { it.isKnown },
)

