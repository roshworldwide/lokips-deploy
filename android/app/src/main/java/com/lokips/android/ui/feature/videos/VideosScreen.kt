package com.lokips.android.ui.feature.videos

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.compose.foundation.layout.height
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.ShareLinks
import kotlinx.coroutines.delay
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

@Composable
fun VideosScreen(
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit = {},
    onOpenPostComments: (String) -> Unit = {},
    vm: VideosViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val store = LocalFeedStore.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    VideosContent(
        reels = ui.reels,
        isLoading = ui.isLoading,
        muted = ui.muted,
        startIndex = ui.startIndex,
        followed = ui.followed,
        currentUserId = vm.currentUserId,
        onBack = onBack,
        onToggleMute = vm::toggleMute,
        onToggleLike = { reel -> vm.toggleLike(reel) { store.toggleLike(it) } },
        onToggleRepost = { reel -> vm.toggleRepost(reel) { store.toggleRepost(it) } },
        onViewPost = { reel -> reel.postId?.let(onOpenPost) },
        onComments = { reel -> reel.postId?.let(onOpenPostComments) },
        onFollow = { reel -> vm.toggleFollow(reel) },
        onOpenProfile = { reel -> onOpenProfile(reel.authorHandle) },
        onShare = { reel ->
            val shareUrl = ShareLinks.post(reel.postId ?: reel.id)
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, shareUrl)
                putExtra(Intent.EXTRA_SUBJECT, reel.caption.ifEmpty { "Check this video" })
            }
            context.startActivity(Intent.createChooser(send, null))
        },
    )
}

@Composable
internal fun VideosContent(
    reels: List<VideoReel>,
    muted: Boolean,
    followed: Set<String>,
    currentUserId: String?,
    isLoading: Boolean = false,
    startIndex: Int = 0,
    onBack: () -> Unit,
    onToggleMute: () -> Unit,
    onToggleLike: (VideoReel) -> Unit,
    onToggleRepost: (VideoReel) -> Unit,
    onViewPost: (VideoReel) -> Unit,
    onComments: (VideoReel) -> Unit,
    onFollow: (VideoReel) -> Unit,
    onOpenProfile: (VideoReel) -> Unit,
    onShare: (VideoReel) -> Unit,
) {
    if (isLoading && reels.isEmpty()) {
        Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
        }
        return
    }

    if (reels.isEmpty()) {
        Column(
            modifier = Modifier.fillMaxSize().background(Color.Black).padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Text("🎬", style = LokipsType.sans(64), color = Color.White)
            Spacer(Modifier.size(16.dp))
            Text(
                "No Videos Yet",
                style = LokipsType.sans(24, FontWeight.Bold),
                color = Color.White,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.size(8.dp))
            Text(
                "When users post videos on the Social feed, they'll appear here as reels.",
                style = LokipsType.sans(15),
                color = Color.White.copy(alpha = 0.7f),
                textAlign = TextAlign.Center,
            )
        }
        return
    }

    val pagerState = rememberPagerState(
        initialPage = startIndex.coerceIn(0, reels.size - 1),
        pageCount = { reels.size },
    )

    VerticalPager(state = pagerState, modifier = Modifier.fillMaxSize().background(Color.Black)) { page ->
        val reel = reels[page]
        ReelPage(
            reel = reel,
            isActive = page == pagerState.currentPage,
            muted = muted,
            isFollowing = reel.authorId in followed,
            isCurrentUser = reel.authorId == currentUserId,
            onBack = onBack,
            onToggleMute = onToggleMute,
            onToggleLike = { onToggleLike(reel) },
            onToggleRepost = { onToggleRepost(reel) },
            onViewPost = { onViewPost(reel) },
            onComments = { onComments(reel) },
            onFollow = { onFollow(reel) },
            onOpenProfile = { onOpenProfile(reel) },
            onShare = { onShare(reel) },
        )
    }
}

@Composable
private fun ReelPage(
    reel: VideoReel,
    isActive: Boolean,
    muted: Boolean,
    isFollowing: Boolean,
    isCurrentUser: Boolean,
    onBack: () -> Unit,
    onToggleMute: () -> Unit,
    onToggleLike: () -> Unit,
    onToggleRepost: () -> Unit,
    onViewPost: () -> Unit,
    onComments: () -> Unit,
    onFollow: () -> Unit,
    onOpenProfile: () -> Unit,
    onShare: () -> Unit,
) {
    var paused by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf(0f) }
    val noRipple = remember { MutableInteractionSource() }

    Box(Modifier.fillMaxSize()) {
        VideoSurface(
            url = reel.video,
            isActive = isActive,
            muted = muted,
            paused = paused,
            poster = reel.thumbnail,
            onProgress = { progress = it },
        )

        Box(
            Modifier
                .fillMaxSize()
                .clickable(interactionSource = noRipple, indication = null) { paused = !paused },
        )

        Box(
            Modifier
                .fillMaxSize()
                .background(Brush.verticalGradient(0.5f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.55f))),
        )

        if (paused) {
            Icon(
                Icons.Filled.PlayArrow, null,
                tint = Color.White.copy(alpha = 0.85f),
                modifier = Modifier.align(Alignment.Center).size(56.dp),
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(top = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.35f))
                    .clickable { onBack() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = Color.White, modifier = Modifier.size(18.dp))
            }
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .navigationBarsPadding()
                .padding(end = 12.dp, bottom = 104.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            RailButton(
                if (reel.liked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                CompactNumber.format(reel.likes),
                if (reel.liked) LokipsTheme.colors.like else Color.White,
                onToggleLike,
            )
            RailButton(
                Icons.Outlined.Repeat,
                CompactNumber.format(reel.reposts),
                if (reel.reposted) LokipsTheme.colors.success else Color.White,
                onToggleRepost,
            )
            RailButton(Icons.Outlined.ChatBubbleOutline, CompactNumber.format(reel.comments), Color.White, onComments)
            RailButton(Icons.Outlined.Share, null, Color.White, onShare)
            RailButton(if (muted) Icons.Filled.VolumeOff else Icons.Filled.VolumeUp, null, Color.White, onToggleMute)
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                UserAvatar(reel.authorName, reel.authorAvatar, size = 40.dp, modifier = Modifier.clickable { onOpenProfile() })
                Text(reel.authorName, style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.White)
                if (!isCurrentUser) {
                    Spacer(Modifier.size(2.dp))
                    FollowPill(isFollowing, onFollow)
                }
            }

            if (reel.postId != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(50))
                        .background(Color.White)
                        .clickable { onViewPost() }
                        .padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Text("View Post →", style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.Black)
                }
            }

            Box(
                Modifier
                    .fillMaxWidth()
                    .height(3.dp)
                    .clip(RoundedCornerShape(50))
                    .background(Color.White.copy(alpha = 0.3f)),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(progress.coerceIn(0f, 1f))
                        .height(3.dp)
                        .background(Color.White),
                )
            }
        }
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun VideoSurface(
    url: String,
    isActive: Boolean,
    muted: Boolean,
    paused: Boolean,
    poster: String?,
    onProgress: (Float) -> Unit = {},
) {
    if (LocalInspectionMode.current) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            if (!poster.isNullOrEmpty()) {
                AsyncImage(model = poster, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
        }
        return
    }

    val context = LocalContext.current
    val exo = remember {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_ONE
            playWhenReady = false
        }
    }
    var ready by remember { mutableStateOf(false) }
    var errored by remember { mutableStateOf(false) }

    DisposableEffect(url) {
        ready = false
        errored = false
        exo.setMediaItem(MediaItem.fromUri(url))
        exo.prepare()
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_READY) { ready = true; errored = false }
            }
            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                errored = true
            }
        }
        exo.addListener(listener)
        onDispose { exo.removeListener(listener) }
    }
    DisposableEffect(Unit) { onDispose { exo.release() } }
    LaunchedEffect(isActive, paused) { exo.playWhenReady = isActive && !paused }
    LaunchedEffect(muted) { exo.volume = if (muted) 0f else 1f }
    LaunchedEffect(isActive, url) {
        if (!isActive) {
            onProgress(0f)
            return@LaunchedEffect
        }
        while (true) {
            val duration = exo.duration
            if (duration > 0) {
                onProgress((exo.currentPosition.toFloat() / duration.toFloat()).coerceIn(0f, 1f))
            }
            delay(250)
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    player = exo
                    useController = false
                    resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                    setBackgroundColor(android.graphics.Color.BLACK)
                }
            },
            modifier = Modifier.fillMaxSize(),
        )
        if (!ready && !errored && !poster.isNullOrEmpty()) {
            AsyncImage(model = poster, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        if (errored) {
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("⚠️", style = LokipsType.sans(48), color = Color.White)
                Spacer(Modifier.size(16.dp))
                Text("Video failed to load", style = LokipsType.sans(16), color = Color.White)
            }
        }
    }
}

@Composable
private fun FollowPill(isFollowing: Boolean, onClick: () -> Unit) {
    Text(
        if (isFollowing) "Following" else "Follow",
        style = LokipsType.sans(13, FontWeight.Bold),
        color = if (isFollowing) Color.White else Color.Black,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .then(if (isFollowing) Modifier.border(1.dp, Color.White.copy(alpha = 0.6f), RoundedCornerShape(50)) else Modifier.background(Color.White))
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 6.dp),
    )
}

@Composable
private fun RailButton(icon: ImageVector, count: String?, tint: Color, onClick: () -> Unit) {
    Column(
        modifier = Modifier.size(48.dp).clickable { onClick() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(24.dp))
        if (count != null) {
            Text(count, style = LokipsType.sans(12, FontWeight.SemiBold), color = Color.White)
        }
    }
}
