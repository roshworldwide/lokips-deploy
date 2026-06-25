package com.lokips.android.ui.feature.videos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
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

/**
 * A runtime reel — backed by a real [Post] ([postId] set) or a demo clip.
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
)

/**
 * Videos VM — port of iOS `VideosView`. Loads real video posts (FOR_YOU, ≤50),
 * seeds them into the shared [FeedStore], then appends the public demo reels.
 */
@HiltViewModel
class VideosViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val followRepository: FollowRepository,
    private val feedStore: FeedStore,
    private val sessionManager: SessionManager,
) : ViewModel() {

    data class UiState(
        val reels: List<VideoReel> = emptyList(),
        val muted: Boolean = true,
        val followed: Set<String> = emptySet(),
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    val currentUserId: String? get() = sessionManager.user?.id

    init { load() }

    private fun load() {
        viewModelScope.launch {
            val loaded = mutableListOf<VideoReel>()
            val page = runCatching { postRepository.feed(PostRepository.FeedKind.FOR_YOU, cursor = null, limit = 50) }.getOrNull()
            page?.items.orEmpty()
                .filter { it.mediaType == PostMediaType.VIDEO }
                .forEach { p ->
                    val url = p.heroMediaUrl ?: return@forEach
                    if (feedStore.post(p.id) == null) feedStore.prepend(p)
                    loaded.add(p.toReel(url))
                }
            loaded.addAll(DemoReels.all)

            // Pre-seed follow state for real authors the viewer already follows.
            val following = sessionManager.user?.followingList?.toSet().orEmpty()
            _ui.update { it.copy(reels = loaded, followed = following) }
        }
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

    /** Follow toggle — real (non-demo) authors hit the backend; demo authors stay local. */
    fun toggleFollow(reel: VideoReel) {
        val wasFollowing = reel.authorId in _ui.value.followed
        _ui.update {
            val next = it.followed.toMutableSet()
            if (wasFollowing) next.remove(reel.authorId) else next.add(reel.authorId)
            it.copy(followed = next)
        }
        if (reel.postId != null && !reel.authorId.startsWith("demo-")) {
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

/**
 * Demo clips — mirror of iOS `DemoReels` (public Big Buck Bunny samples). Shown
 * after real posts so the reel feed is never empty.
 */
object DemoReels {
    val all: List<VideoReel> = listOf(
        VideoReel("reel-1", "demo-sarahchen", "Sarah Chen", "sarahchen", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4", caption = "Check out our new AI model in action! Real-time object detection running at 60fps. 🚀", likes = 456, reposts = 89, comments = 34, liked = false, reposted = false, postId = null),
        VideoReel("reel-2", "demo-marcuslee", "Marcus Lee", "marcuslee", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4", caption = "Built this dashboard in 2 hours using our new component library. What do you think?", likes = 1203, reposts = 210, comments = 88, liked = false, reposted = false, postId = null),
        VideoReel("reel-3", "demo-priyanair", "Priya Nair", "priyanair", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_5MB.mp4", caption = "Voice cloning demo — input any text and hear it in any voice. The future of TTS is here! 🎙️", likes = 902, reposts = 142, comments = 61, liked = false, reposted = false, postId = null),
        VideoReel("reel-4", "demo-diegot", "Diego Torres", "diegot", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4", caption = "Startup pitch day! Here is our 60-second elevator pitch for the AI marketplace.", likes = 318, reposts = 44, comments = 19, liked = false, reposted = false, postId = null),
        VideoReel("reel-5", "demo-aishak", "Aisha Khan", "aishak", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_2MB.mp4", caption = "Fine-tuning a model live — watch the loss curve drop in real time. 📉", likes = 2104, reposts = 388, comments = 175, liked = false, reposted = false, postId = null),
        VideoReel("reel-6", "demo-tombecker", "Tom Becker", "tombecker", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4", caption = "Shipping a feature end-to-end before lunch. Let's go. 🛠️", likes = 76, reposts = 9, comments = 4, liked = false, reposted = false, postId = null),
        VideoReel("reel-7", "demo-linapark", "Lina Park", "linapark", null, "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4", caption = "Designing the new onboarding flow in Figma → production in a day. ✨", likes = 540, reposts = 70, comments = 28, liked = false, reposted = false, postId = null),
    )
}
