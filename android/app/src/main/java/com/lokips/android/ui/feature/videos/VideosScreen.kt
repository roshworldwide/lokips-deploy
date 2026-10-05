package com.lokips.android.ui.feature.videos

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.offset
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
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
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
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.compose.foundation.layout.height
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.MediaAspect
import kotlinx.coroutines.delay
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Clips — the vertical TikTok-style player (code name Videos), port of iOS
 * `VideosView`. Only real video posts (full like/repost/comment/follow); no
 * demo/mock clips.
 */
@Composable
fun VideosScreen(
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit = {},
    // Opens the post scrolled to its comments section (comment rail button).
    onOpenPostComments: (String) -> Unit = {},
    /**
     * Share spec §1 — opens the in-app Send video screen for this reel.
     * Defaulted to a no-op so headless/screenshot renders need not supply it.
     */
    onSendVideo: (VideoReel) -> Unit = {},
    vm: VideosViewModel = hiltViewModel(),
) {
    val store = LocalFeedStore.current
    val ui by vm.ui.collectAsStateWithLifecycle()

    VideosContent(
        reels = ui.reels,
        isLoading = ui.isLoading,
        muted = ui.muted,
        startIndex = ui.startIndex,
        followed = ui.followed,
        requested = ui.requested,
        startUnavailable = ui.startUnavailable,
        startError = ui.startError,
        currentUserId = vm.currentUserId,
        onBack = onBack,
        onToggleMute = vm::toggleMute,
        onToggleLike = { reel -> vm.toggleLike(reel) { store.toggleLike(it) } },
        onToggleRepost = { reel -> vm.toggleRepost(reel) { store.toggleRepost(it) } },
        onViewPost = { reel -> reel.postId?.let(onOpenPost) },
        onComments = { reel -> reel.postId?.let(onOpenPostComments) },
        onFollow = { reel -> vm.toggleFollow(reel) },
        onOpenProfile = { reel -> onOpenProfile(reel.authorHandle) },
        onReelViewed = store::recordImpression,
        onPageSettled = vm::loadMoreIfNeeded,
        // Share spec §1: the in-app Send video screen, not the OS chooser.
        // Copy link and WhatsApp live in that screen's header, so leaving
        // Lokips is still one tap from here.
        onShare = { reel -> onSendVideo(reel) },
    )
}

/**
 * Stateless reel feed — empty placeholder or the vertical pager of [ReelPage]s.
 * Extracted so it renders headlessly (Roborazzi) without a Hilt host; the real
 * ExoPlayer surface is skipped under [LocalInspectionMode] (see [VideoSurface]).
 */
@Composable
internal fun VideosContent(
    reels: List<VideoReel>,
    muted: Boolean,
    followed: Set<String>,
    currentUserId: String?,
    // Defaults to false so already-populated callers (screenshot tests, previews)
    // keep rendering the pager without having to pass a load flag.
    isLoading: Boolean = false,
    // Page the pager opens on — the tapped feed video's index (0 from the drawer).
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
    onReelViewed: (String) -> Unit = {},
    /** The page the pager settled on — drives continuous loading of the stream. */
    onPageSettled: (Int) -> Unit = {},
    /** Private authors with a pending follow request — their pill reads "Requested". */
    requested: Set<String> = emptySet(),
    /** Opened on a clip that can't be fetched (see [VideosViewModel.UiState.startUnavailable]). */
    startUnavailable: Boolean = false,
    /** Opened on a clip that failed to load for another reason (offline, server). */
    startError: String? = null,
) {
    if (startUnavailable || startError != null) {
        ClipUnavailable(onBack, problem = startError)
        return
    }

    // Still fetching: a black screen with a spinner, NOT "No Clips Yet". The empty
    // state is only truthful once the load has actually completed.
    if (isLoading && reels.isEmpty()) {
        Box(
            Modifier.fillMaxSize().background(Color.Black).semantics { contentDescription = "Loading clips" },
            contentAlignment = Alignment.Center,
        ) {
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
            Text("🎬", style = LokipsType.sans(64), color = Color.White, modifier = Modifier.clearAndSetSemantics { })
            Spacer(Modifier.size(16.dp))
            Text(
                "No Clips Yet",
                style = LokipsType.sans(24, FontWeight.Bold),
                color = Color.White,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            Spacer(Modifier.size(8.dp))
            Text(
                "When people post videos on the Social feed, they'll appear here as clips.",
                style = LokipsType.sans(15),
                color = Color.White.copy(alpha = 0.7f),
                textAlign = TextAlign.Center,
            )
        }
        return
    }

    // The pager is only composed once reels are non-empty, and startIndex lands
    // in the SAME UiState update as the reels — so initialPage is correct here.
    val pagerState = rememberPagerState(
        initialPage = startIndex.coerceIn(0, reels.size - 1),
        pageCount = { reels.size },
    )

    // A reel that settles on screen is a view — same POST /posts/:id/impression
    // the feed card logs, so video views reach the revenue/analytics screens.
    LaunchedEffect(pagerState.currentPage, reels.size) {
        reels.getOrNull(pagerState.currentPage)?.postId?.let(onReelViewed)
        onPageSettled(pagerState.currentPage)
    }

    VerticalPager(
        state = pagerState,
        modifier = Modifier.fillMaxSize().background(Color.Black).semantics { paneTitle = "Clips" },
    ) { page ->
        val reel = reels[page]
        ReelPage(
            reel = reel,
            isActive = page == pagerState.currentPage,
            muted = muted,
            isFollowing = reel.authorId in followed,
            isRequested = reel.authorId in requested,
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

/**
 * A shared clip (or any clip the player was opened on) that no longer exists
 * for this viewer — deleted, its author deactivated, a block either way. Said
 * plainly, with a way back; the stream is NOT started in its place, which
 * would look like the share opened the wrong video (Blank 67, P-j).
 */
@Composable
private fun ClipUnavailable(onBack: () -> Unit, problem: String? = null) {
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        Box(
            modifier = Modifier
                .align(Alignment.TopStart)
                .statusBarsPadding()
                .padding(start = 16.dp, top = 12.dp)
                .size(40.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.15f))
                .clickable { onBack() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = Color.White, modifier = Modifier.size(18.dp))
        }
        Column(
            modifier = Modifier.align(Alignment.Center).padding(horizontal = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Offline or a server error is said as such — "no longer
            // available" only when the clip really is gone.
            Text(
                problem ?: "This post is no longer available",
                style = LokipsType.sans(17, FontWeight.SemiBold),
                color = Color.White,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            if (problem == null) {
                Text(
                    "It may have been deleted, or its account is no longer available.",
                    style = LokipsType.sans(14),
                    color = Color.White.copy(alpha = 0.7f),
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun ReelPage(
    reel: VideoReel,
    isActive: Boolean,
    muted: Boolean,
    isFollowing: Boolean,
    isRequested: Boolean,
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
    // 0..1 playback fraction of the active player, polled ~4x/sec (issue 10).
    var progress by remember { mutableStateOf(0f) }
    // Scrubbing the progress bar: playback pauses, and [seekTo] (0..1) moves the player.
    var scrubbing by remember { mutableStateOf(false) }
    var seekTo by remember { mutableStateOf<Float?>(null) }
    val noRipple = remember { MutableInteractionSource() }

    Box(Modifier.fillMaxSize()) {
        // Real ExoPlayer surface — plays only while this page is active + not paused.
        VideoSurface(
            url = reel.video,
            isActive = isActive,
            muted = muted,
            paused = paused || scrubbing,
            poster = reel.thumbnail,
            seekTo = seekTo,
            // While dragging, the bar shows the finger's position, not the player's.
            onProgress = { if (!scrubbing) progress = it },
        )

        // Tap layer → toggle play/pause (no real player yet, but the gesture parity stays).
        Box(
            Modifier
                .fillMaxSize()
                .clickable(interactionSource = noRipple, indication = null) { paused = !paused },
        )

        // Bottom scrim gradient.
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

        // Top bar — back arrow, kept clear of the status bar (edge-to-edge safe)
        // and raised so it never underlaps the video's own overlays.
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

        // Right rail — like · repost · comment · share · mute.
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
                if (reel.liked) "Unlike clip" else "Like clip",
                onToggleLike,
            )
            RailButton(
                Icons.Outlined.Repeat,
                CompactNumber.format(reel.reposts),
                if (reel.reposted) LokipsTheme.colors.success else Color.White,
                if (reel.reposted) "Undo repost" else "Repost clip",
                onToggleRepost,
            )
            RailButton(LokipsIcons.Reply, CompactNumber.format(reel.comments), Color.White, "Replies", onComments)
            RailButton(Icons.Outlined.Share, null, Color.White, "Share clip", onShare)
            RailButton(
                if (muted) Icons.Filled.VolumeOff else Icons.Filled.VolumeUp, null, Color.White,
                if (muted) "Unmute clip" else "Mute clip",
                onToggleMute,
            )
        }

        // Bottom-left — author, follow, caption, View Post. navigationBarsPadding
        // keeps the View Post button above the gesture/navigation bar.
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
                // Author name only — web deliberately omits the @handle here.
                Text(reel.authorName, style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.White)
                if (!isCurrentUser) {
                    Spacer(Modifier.size(2.dp))
                    FollowPill(isFollowing, isRequested, onFollow)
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

            // Instagram-style playback progress, BELOW the View Post button
            // (issue 10) — now scrubbable: drag or tap along it to seek.
            ReelScrubber(
                progress = progress,
                onScrub = { f ->
                    progress = f
                    seekTo = f
                },
                onScrubbingChange = { scrubbing = it },
            )
        }
    }
}

/**
 * The reel's progress bar, scrubbable the way Instagram's is (client
 * 2026-09-30): press anywhere on it and drag left or right to move back or
 * forward through the video, or tap a spot to jump there. The line thickens
 * and shows a handle while scrubbing; playback pauses during the drag. No skip
 * buttons, by design. The 24dp-tall hit area makes the 3dp line easy to grab,
 * and a horizontal drag here doesn't fight the vertical reel pager.
 */
@Composable
private fun ReelScrubber(progress: Float, onScrub: (Float) -> Unit, onScrubbingChange: (Boolean) -> Unit) {
    var widthPx by remember { mutableStateOf(1) }
    var active by remember { mutableStateOf(false) }
    val scrub by rememberUpdatedState(onScrub)
    val setScrubbing by rememberUpdatedState(onScrubbingChange)
    val lineHeight by animateDpAsState(if (active) 6.dp else 3.dp, label = "scrubber")
    val fraction = progress.coerceIn(0f, 1f)
    fun at(x: Float) = scrub((x / widthPx).coerceIn(0f, 1f))

    BoxWithConstraints(
        Modifier
            .fillMaxWidth()
            .height(24.dp)
            .onSizeChanged { widthPx = it.width.coerceAtLeast(1) }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragStart = { offset ->
                        active = true
                        setScrubbing(true)
                        at(offset.x)
                    },
                    onDragEnd = {
                        active = false
                        setScrubbing(false)
                    },
                    onDragCancel = {
                        active = false
                        setScrubbing(false)
                    },
                    onHorizontalDrag = { change, _ ->
                        change.consume()
                        at(change.position.x)
                    },
                )
            }
            .pointerInput(Unit) { detectTapGestures { offset -> at(offset.x) } },
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(lineHeight)
                .clip(RoundedCornerShape(50))
                .background(Color.White.copy(alpha = 0.3f)),
        ) {
            Box(Modifier.fillMaxWidth(fraction).height(lineHeight).background(Color.White))
        }
        if (active) {
            Box(
                Modifier
                    .offset(x = maxWidth * fraction - 7.dp)
                    .size(14.dp)
                    .clip(CircleShape)
                    .background(Color.White),
            )
        }
    }
}

/**
 * Real Media3 ExoPlayer surface; shows the poster until the first frame is ready.
 * [onProgress] receives the 0..1 playback fraction, polled ~4x/sec while the
 * page is active (guarded when the duration is unknown/<=0).
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun VideoSurface(
    url: String,
    isActive: Boolean,
    muted: Boolean,
    paused: Boolean,
    poster: String?,
    /** Latest scrub position (0..1) to seek to; null = never scrubbed. */
    seekTo: Float? = null,
    onProgress: (Float) -> Unit = {},
) {
    // Preview / headless render (Roborazzi): no real ExoPlayer — show the poster
    // over a black surface, exactly like the pre-first-frame state at runtime.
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
    // The clip's own shape, learned from the decoder. Null until the first
    // frame is sized, which resolves to FIT below — the safe default, so a
    // horizontal clip is never briefly cropped before we know what it is.
    var shape by remember { mutableStateOf<MediaAspect.Shape?>(null) }

    DisposableEffect(url) {
        ready = false
        errored = false
        shape = null
        exo.setMediaItem(MediaItem.fromUri(url))
        exo.prepare()
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_READY) { ready = true; errored = false }
            }
            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                errored = true
            }
            // Mirrors iOS's `presentationSize` observer and web's
            // `onLoadedMetadata`: the resize mode can only be decided once the
            // decoder reports the real dimensions.
            override fun onVideoSizeChanged(videoSize: VideoSize) {
                shape = MediaAspect.classifySize(
                    videoSize.width,
                    videoSize.height,
                    videoSize.pixelWidthHeightRatio,
                )
            }
        }
        exo.addListener(listener)
        onDispose { exo.removeListener(listener) }
    }
    DisposableEffect(Unit) { onDispose { exo.release() } }
    LaunchedEffect(isActive, paused) { exo.playWhenReady = isActive && !paused }
    LaunchedEffect(muted) { exo.volume = if (muted) 0f else 1f }
    LaunchedEffect(seekTo) {
        val f = seekTo ?: return@LaunchedEffect
        val duration = exo.duration
        if (duration > 0) exo.seekTo((f * duration).toLong())
    }
    // Poll the position ~4x/sec while this page is the active one; fraction =
    // currentPosition/duration, skipped while duration is still unknown (<= 0).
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

    // This frame is always 9:16, so it is the one surface where filling is
    // legal — and only for a clip that is itself vertical. A 16:9 talking head
    // fits instead: centred, with the leftover area left black. Zooming it to
    // fill is what cut foreheads off.
    val fill = MediaAspect.shouldFill(shape, MediaAspect.Frame.VERTICAL)

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    player = exo
                    useController = false
                    setBackgroundColor(android.graphics.Color.BLACK)
                }
            },
            // resizeMode is set here, not in `factory`: the factory runs once,
            // but `fill` flips later when the decoder reports the video size.
            update = { view ->
                view.resizeMode = if (fill) {
                    AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                } else {
                    AspectRatioFrameLayout.RESIZE_MODE_FIT
                }
            },
            modifier = Modifier.fillMaxSize(),
        )
        if (!ready && !errored && !poster.isNullOrEmpty()) {
            // Match the player, or the still and the moving video disagree.
            AsyncImage(
                model = poster,
                contentDescription = null,
                contentScale = if (fill) ContentScale.Crop else ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        }
        // Hard error overlay — mirrors web's ⚠️ "Video failed to load".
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
private fun FollowPill(isFollowing: Boolean, isRequested: Boolean, onClick: () -> Unit) {
    // A pending request to a private author reads "Requested", outlined like
    // "Following" — it is not a follow, and must not look like an open Follow.
    val outlined = isFollowing || isRequested
    Text(
        when {
            isFollowing -> "Following"
            isRequested -> "Requested"
            else -> "Follow"
        },
        style = LokipsType.sans(13, FontWeight.Bold),
        color = if (outlined) Color.White else Color.Black,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .then(if (outlined) Modifier.border(1.dp, Color.White.copy(alpha = 0.6f), RoundedCornerShape(50)) else Modifier.background(Color.White))
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 6.dp),
    )
}

@Composable
private fun RailButton(icon: ImageVector, count: String?, tint: Color, label: String, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .size(48.dp)
            .clickable(onClickLabel = label) { onClick() }
            .semantics(mergeDescendants = true) { contentDescription = if (count != null) "$label, $count" else label },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(24.dp))
        if (count != null) {
            Text(count, style = LokipsType.sans(12, FontWeight.SemiBold), color = Color.White)
        }
    }
}
