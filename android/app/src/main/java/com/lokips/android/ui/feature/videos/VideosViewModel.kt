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
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject

/**
 * A runtime reel — backed by a real [Post] ([postId] set).
 * [video] is the playback URL; [thumbnail] is an optional poster.
 * [key] is unique per slot in this session: once every video has been seen the
 * server serves them again, so one post can fill several slots.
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
    val key: String = id,
)

/**
 * Videos VM — port of iOS `VideosView`. Loads real video posts (FOR_YOU,
 * contentType=video) and seeds them into the shared [FeedStore]. No demo/mock
 * reels: an empty result renders the (truthful) empty state once loading settles.
 *
 * Continuous scrolling: [loadMore] follows the server's cursor, appending each
 * page in the order it arrives. The server already puts unviewed videos first
 * and keeps one account's videos apart (across page boundaries too), so reels
 * are never re-ordered here. Repeats are kept: once nothing unviewed is left
 * the server deliberately serves the viewed videos again, lap after lap, and
 * dropping them would dead-end the pager. The only reels dropped are the
 * deep-linked start video when the server serves it (once, since it was
 * already put first here) and a video identical to the one right before it.
 * Every slot the pager settles on is reported as a view, repeats included
 * ([reelSettled]).
 */
@HiltViewModel
class VideosViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val followRepository: FollowRepository,
    private val feedStore: FeedStore,
    private val sessionManager: SessionManager,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    /** Post id the pager should open on (feed video tap), or null from the drawer. */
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
         * "No Videos Yet" empty state while this is set, otherwise it flashes
         * for the duration of the feed request on every entry.
         */
        val isLoading: Boolean = true,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    /** Cursor for the next page of videos; null once the server has no more. */
    private var nextCursor: String? = null
    private var isLoadingMore = false

    /**
     * The deep-linked start video, when it wasn't on the first page and was put
     * first here. Dropped the first time the server serves it, then cleared.
     */
    private var insertedStartId: String? = null

    /** Numbers each reel's slot, so [VideoReel.key] stays unique when a video repeats. */
    private var nextSlot = 0

    /**
     * Slots ([VideoReel.key]) whose showing has been reported. Concurrent: a
     * failed report takes its slot back out from the app scope's worker thread.
     */
    private val reportedSlots: MutableSet<String> = ConcurrentHashMap.newKeySet()

    init { load() }

    private fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = true) }
            val loaded = mutableListOf<VideoReel>()
            // Server-ordered VIDEO feed: only video posts, unviewed first in a
            // per-session random order with authors scattered, then viewed ones.
            // Previously this fetched the mixed feed and filtered client-side,
            // which starved the reels list (few videos on page 1).
            val page = runCatching { fetchPage(cursor = null) }.getOrNull()
            loaded += reelsOf(page?.items.orEmpty(), previousId = null)

            // Deep-linked start video not in the page? Fetch it and put it first,
            // keeping the next reel by a different account where one exists.
            if (startPostId != null && loaded.none { it.postId == startPostId }) {
                val p = runCatching { postRepository.fetch(startPostId) }.getOrNull()
                val url = p?.heroMediaUrl
                if (p != null && url != null && p.mediaType == PostMediaType.VIDEO) {
                    feedStore.cache(listOf(p))
                    insertedStartId = p.id
                    val spaced = spacedAfterStart(listOf(reelFor(feedStore.post(p.id) ?: p, url)) + loaded)
                    loaded.clear()
                    loaded += spaced
                }
            }
            val startIndex = startPostId?.let { id -> loaded.indexOfFirst { it.postId == id } }
                ?.takeIf { it >= 0 } ?: 0

            // Pre-seed follow state for real authors the viewer already follows.
            val following = sessionManager.user?.followingList?.toSet().orEmpty()
            // Cursor and reels land together, so a page can't be appended to a
            // list this update is about to replace.
            nextCursor = page?.nextCursor
            _ui.update { it.copy(reels = loaded, followed = following, startIndex = startIndex, isLoading = false) }
        }
    }

    /**
     * Append the next page of videos (the pager calls this a few reels before
     * the end). No-op while a page is in flight or once the cursor runs out; a
     * failed page is simply retried on the next call.
     */
    fun loadMore() {
        if (isLoadingMore || nextCursor == null) return
        isLoadingMore = true
        viewModelScope.launch {
            // A page can come out empty (e.g. just the deep-linked start video,
            // or nothing playable); follow the cursor a few pages rather than
            // stall the pager on it.
            var attempts = 0
            while (attempts++ < 3) {
                val cursor = nextCursor ?: break
                val page = runCatching { fetchPage(cursor) }.getOrNull() ?: break
                nextCursor = page.nextCursor
                val more = reelsOf(page.items, previousId = _ui.value.reels.lastOrNull()?.postId)
                if (more.isNotEmpty()) {
                    _ui.update { it.copy(reels = it.reels + more) }
                    break
                }
            }
            isLoadingMore = false
        }
    }

    private suspend fun fetchPage(cursor: String?) =
        postRepository.feed(PostRepository.FeedKind.FOR_YOU, cursor = cursor, limit = 20, contentType = "video")

    /**
     * Playable reels from [posts], in server order. Repeats of earlier reels
     * stay (see the class doc); [previousId] is the reel they follow on.
     */
    private fun reelsOf(posts: List<Post>, previousId: String?): List<VideoReel> {
        var last = previousId
        return posts.mapNotNull { p ->
            val url = p.heroMediaUrl ?: return@mapNotNull null
            if (p.id == insertedStartId) {
                insertedStartId = null
                return@mapNotNull null
            }
            if (p.id == last) return@mapNotNull null
            last = p.id
            // cache() (not prepend) — seeds the SSOT for engagement sync
            // WITHOUT reordering the feed tab, so the feed's scroll
            // position survives a round trip through the reels player.
            feedStore.cache(listOf(p))
            reelFor(feedStore.post(p.id) ?: p, url)
        }
    }

    /** A reel for [post] in the next slot — a repeat shows the like state already on screen. */
    private fun reelFor(post: Post, url: String): VideoReel = post.toReel(url, key = "${post.id}#${nextSlot++}")

    /**
     * The pager settled on [reel]: a view, reported once per slot. A video
     * served again on a rewatch lap fills a new slot and is reported again, so
     * the server's last-seen time moves and the next lap is ordered afresh.
     * Settling on the same slot again (swiping back to it, a page landing,
     * returning from View Post) is the same showing and isn't reported twice.
     * A report that doesn't get through is forgotten, so that slot is
     * reported the next time the pager settles on it.
     */
    fun reelSettled(reel: VideoReel) {
        val postId = reel.postId ?: return
        if (!reportedSlots.add(reel.key)) return
        feedStore.recordReelView(postId) { reportedSlots.remove(reel.key) }
    }

    fun toggleMute() = _ui.update { it.copy(muted = !it.muted) }

    /** Optimistic like; [onPostLike] forwards to the FeedStore for real posts. */
    fun toggleLike(reel: VideoReel, onPostLike: (String) -> Unit) {
        val liked = !reel.liked
        mutate(reel.id) { if (it.liked == liked) it else it.copy(liked = liked, likes = it.likes + if (liked) 1 else -1) }
        reel.postId?.let(onPostLike)
    }

    fun toggleRepost(reel: VideoReel, onPostRepost: (String) -> Unit) {
        val reposted = !reel.reposted
        mutate(reel.id) {
            if (it.reposted == reposted) it else it.copy(reposted = reposted, reposts = it.reposts + if (reposted) 1 else -1)
        }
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

    /** Applies [transform] to every slot showing post [id] (a video can repeat). */
    private fun mutate(id: String, transform: (VideoReel) -> VideoReel) {
        _ui.update { state ->
            if (state.reels.none { it.id == id }) return@update state
            state.copy(reels = state.reels.map { if (it.id == id) transform(it) else it })
        }
    }
}

/**
 * [reels] with the deep-linked start video first. The server keeps one
 * account's videos apart but never saw the start video, so when the reel after
 * it is by the same account, a later reel by another account moves up into
 * that slot: the first one whose move doesn't leave two reels by one account
 * side by side, or else simply the first one. Unchanged when no other
 * account's video is loaded.
 */
internal fun spacedAfterStart(reels: List<VideoReel>): List<VideoReel> {
    if (reels.size < 3 || reels[1].authorId != reels[0].authorId) return reels
    val others = (2 until reels.size).filter { reels[it].authorId != reels[0].authorId }
    // The last reel's next neighbour is the next page, which isn't known yet.
    val pick = others.firstOrNull { j -> j < reels.size - 1 && reels[j - 1].authorId != reels[j + 1].authorId }
        ?: others.firstOrNull()
        ?: return reels
    return reels.toMutableList().apply { add(1, removeAt(pick)) }
}

private fun Post.toReel(url: String, key: String) = VideoReel(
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
    key = key,
)

