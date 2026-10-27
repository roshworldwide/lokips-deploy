package com.lokips.android.ui.feature.videos

import android.content.Intent
import android.os.SystemClock
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.foundation.systemGestureExclusion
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
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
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
import androidx.media3.exoplayer.SeekParameters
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

/**
 * Videos / Reels — vertical TikTok-style player, port of iOS `VideosView`. Only
 * real video posts (full like/repost/comment/follow); no demo/mock clips.
 */
@Composable
fun VideosScreen(
    onBack: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit = {},
    // Opens the post scrolled to its comments section (comment rail button).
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
        onReelViewed = vm::reelSettled,
        onNearEnd = vm::loadMore,
        onShare = { reel ->
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                // Path-based link (not the old hash route) so it gets a real
                // Open-Graph preview — see ShareLinks.post (client 2026-08-14).
                putExtra(Intent.EXTRA_TEXT, ShareLinks.post(reel.id))
                putExtra(Intent.EXTRA_SUBJECT, reel.caption.ifEmpty { "Check this video" })
            }
            context.startActivity(Intent.createChooser(send, null))
        },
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
    // A reel settled on screen; fires again for the same slot (a page landing),
    // so the handler keeps it to one report per slot.
    onReelViewed: (VideoReel) -> Unit = {},
    // Asks for the next page of videos — fired a few reels before the end.
    onNearEnd: () -> Unit = {},
) {
    // Still fetching: a black screen with a spinner, NOT "No Videos Yet". The empty
    // state is only truthful once the load has actually completed.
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

    // The pager is only composed once reels are non-empty, and startIndex lands
    // in the SAME UiState update as the reels — so initialPage is correct here.
    val pagerState = rememberPagerState(
        initialPage = startIndex.coerceIn(0, reels.size - 1),
        pageCount = { reels.size },
    )

    // A reel that settles on screen is a view — same POST /posts/:id/impression
    // the feed card logs, so video views reach the revenue/analytics screens and
    // the server stops re-serving that video until the unviewed ones run out.
    // settledPage (not currentPage, which flips mid-swipe) so a half-swipe that
    // springs back doesn't count the next reel as seen. Every slot counts, a
    // video repeated on a rewatch lap included (VideosViewModel.reelSettled).
    LaunchedEffect(pagerState.settledPage, reels.size) {
        reels.getOrNull(pagerState.settledPage)?.let(onReelViewed)
    }

    // Continuous scrolling: fetch the next page while a few reels remain, so
    // the pager never dead-ends while the server has more videos.
    LaunchedEffect(pagerState.currentPage, reels.size) {
        if (pagerState.currentPage >= reels.size - 3) onNearEnd()
    }

    // Keyed per slot: a video can fill more than one slot once all have been seen.
    VerticalPager(
        state = pagerState,
        key = { reels[it].key },
        modifier = Modifier.fillMaxSize().background(Color.Black),
    ) { page ->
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
    // 0..1 playback fraction of the active player, polled ~4x/sec (issue 10).
    var progress by remember { mutableStateOf(0f) }
    // Non-null while the viewer holds the progress bar: the 0..1 point under
    // their finger. Playback pauses meanwhile and resumes on release.
    var scrubFraction by remember { mutableStateOf<Float?>(null) }
    val noRipple = remember { MutableInteractionSource() }
    val player = rememberReelPlayer()
    val seeker = rememberReelSeeker(player)

    Box(Modifier.fillMaxSize()) {
        // Real ExoPlayer surface — plays only while this page is active, not
        // paused and not being scrubbed.
        VideoSurface(
            player = player,
            url = reel.video,
            isActive = isActive,
            muted = muted,
            paused = paused,
            scrubbing = scrubFraction != null,
            poster = reel.thumbnail,
            // Not while the bar is held: a drag seeks to keyframes, so the
            // player's position trails the finger and would pull the bar back.
            onProgress = { if (scrubFraction == null) progress = it },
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

        // Bottom-left — author, follow, caption, View Post. navigationBarsPadding
        // keeps the View Post button above the gesture/navigation bar. 16dp (not
        // 24): the progress bar's 20dp touch strip adds ~8dp under the bar, so
        // the bar itself still sits ~24dp up.
        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                UserAvatar(reel.authorName, reel.authorAvatar, size = 40.dp, modifier = Modifier.clickable { onOpenProfile() })
                // Author name only — web deliberately omits the @handle here.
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

            // Instagram-style playback progress — translucent-white track with a
            // solid-white fill, sitting BELOW the View Post button (issue 10).
            // Scrubbable: drag along it or tap a point to move through the video.
            // Until the clip's length is known there is nowhere to seek, so the
            // bar stays put and the seeker applies the point once it's ready.
            // (No player under inspection: the bar just follows the finger.)
            ReelScrubber(
                progress = scrubFraction ?: progress,
                isScrubbing = scrubFraction != null,
                onScrub = { fraction ->
                    if (seeker?.drag(fraction) != false) {
                        scrubFraction = fraction
                        progress = fraction
                    }
                },
                // The bar stays where the finger let go: the release seeks
                // there exactly, while the player may still sit on the
                // keyframe the drag last reached.
                onScrubEnd = {
                    scrubFraction?.let { if (seeker?.release(it) != false) progress = it }
                    scrubFraction = null
                },
                onSeek = { fraction ->
                    if (seeker?.release(fraction) != false) progress = fraction
                },
            )
        }
    }
}

/**
 * The reel's playback bar, scrubbable like Instagram's: drag along it to move
 * backward or forward (the bar thickens and the video pauses until release),
 * or tap a point to jump there. Deliberately no skip buttons. The touch strip
 * is taller than the 3dp bar so it can be grabbed; vertical swipes still page.
 * [onScrub] follows a drag and [onScrubEnd] ends it; [onSeek] is a single jump
 * (a tap, or TalkBack setting the progress).
 */
@Composable
private fun ReelScrubber(
    progress: Float,
    isScrubbing: Boolean,
    onScrub: (Float) -> Unit,
    onScrubEnd: () -> Unit,
    onSeek: (Float) -> Unit,
) {
    val scrub by rememberUpdatedState(onScrub)
    val end by rememberUpdatedState(onScrubEnd)
    val seek by rememberUpdatedState(onSeek)
    val barHeight by animateDpAsState(if (isScrubbing) 6.dp else 3.dp, label = "scrubBar")
    Box(
        Modifier
            .fillMaxWidth()
            .height(SCRUB_TOUCH_HEIGHT)
            // The bar runs almost edge to edge, and with gesture navigation a
            // sideways drag that starts near an edge is the system Back
            // gesture. Opt the strip out so the drag scrubs instead.
            .systemGestureExclusion()
            .pointerInput(Unit) {
                detectTapGestures { offset -> seek(scrubFractionAt(offset.x, size.width)) }
            }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragStart = { offset -> scrub(scrubFractionAt(offset.x, size.width)) },
                    onDragEnd = { end() },
                    onDragCancel = { end() },
                ) { change, _ ->
                    change.consume()
                    scrub(scrubFractionAt(change.position.x, size.width))
                }
            }
            .semantics {
                contentDescription = "Video progress"
                progressBarRangeInfo = ProgressBarRangeInfo(progress.coerceIn(0f, 1f), 0f..1f)
                setProgress { target ->
                    seek(target.coerceIn(0f, 1f))
                    true
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(barHeight)
                .clip(RoundedCornerShape(50))
                .background(Color.White.copy(alpha = 0.3f)),
        ) {
            Box(
                Modifier
                    .fillMaxWidth(progress.coerceIn(0f, 1f))
                    .height(barHeight)
                    .background(Color.White),
            )
        }
    }
}

/** Height of the progress bar's touch strip (the visible bar is 3dp, 6dp while dragging). */
private val SCRUB_TOUCH_HEIGHT = 20.dp

/** The 0..1 point of the bar under a touch at [x] px on a bar [width] px wide. */
internal fun scrubFractionAt(x: Float, width: Int): Float =
    if (width <= 0) 0f else (x / width).coerceIn(0f, 1f)

/**
 * Moves the reel's player for the progress bar. While a finger drags, it seeks
 * to the nearest keyframe at most every [DRAG_SEEK_INTERVAL_MS]: an exact seek
 * on every move throws the buffer away each time and stutters on long or
 * remote clips. Letting go (or a tap) makes one exact seek. A touch before the
 * clip's length is known can't seek yet; the point is kept and applied once
 * the player is ready, and [drag] / [release] return false so the bar isn't
 * moved to a point the video isn't at.
 */
@androidx.annotation.OptIn(UnstableApi::class)
private class ReelSeeker(private val player: ExoPlayer) : Player.Listener {
    private var pending: Float? = null
    private var lastDragSeekAt = 0L

    fun drag(fraction: Float): Boolean {
        val total = player.duration
        if (total <= 0) {
            pending = fraction
            return false
        }
        val now = SystemClock.uptimeMillis()
        if (now - lastDragSeekAt >= DRAG_SEEK_INTERVAL_MS) {
            lastDragSeekAt = now
            player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
            player.seekTo(positionAt(fraction, total))
        }
        return true
    }

    fun release(fraction: Float): Boolean {
        val total = player.duration
        if (total <= 0) {
            pending = fraction
            return false
        }
        pending = null
        lastDragSeekAt = 0L
        player.setSeekParameters(SeekParameters.EXACT)
        player.seekTo(positionAt(fraction, total))
        return true
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_READY) pending?.let { release(it) }
    }
}

/** How often a drag along the bar may seek; letting go always lands exactly. */
private const val DRAG_SEEK_INTERVAL_MS = 100L

/** The position [fraction] of the way through a clip [duration] ms long. */
internal fun positionAt(fraction: Float, duration: Long): Long =
    (fraction.coerceIn(0f, 1f) * duration).toLong()

/** The page's [ReelSeeker], listening to [player]; null under inspection (no player). */
@Composable
private fun rememberReelSeeker(player: ExoPlayer?): ReelSeeker? {
    if (player == null) return null
    val seeker = remember(player) { ReelSeeker(player) }
    DisposableEffect(player, seeker) {
        player.addListener(seeker)
        onDispose { player.removeListener(seeker) }
    }
    return seeker
}

/**
 * The reel page's own ExoPlayer — looping, idle until [VideoSurface] starts it
 * — hoisted so the progress bar can seek it. Released with the page. Null
 * under inspection (previews / Roborazzi), where no real player exists.
 */
@Composable
private fun rememberReelPlayer(): ExoPlayer? {
    if (LocalInspectionMode.current) return null
    val context = LocalContext.current
    val exo = remember {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_ONE
            playWhenReady = false
        }
    }
    DisposableEffect(Unit) { onDispose { exo.release() } }
    return exo
}

/**
 * Real Media3 ExoPlayer surface for [player]; shows the poster until the first
 * frame is ready. [onProgress] receives the 0..1 playback fraction, polled
 * ~4x/sec while the page is active (guarded when the duration is unknown/<=0).
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun VideoSurface(
    player: ExoPlayer?,
    url: String,
    isActive: Boolean,
    muted: Boolean,
    paused: Boolean,
    scrubbing: Boolean,
    poster: String?,
    onProgress: (Float) -> Unit = {},
) {
    // Preview / headless render (Roborazzi): no real ExoPlayer — show the poster
    // over a black surface, exactly like the pre-first-frame state at runtime.
    if (player == null) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            if (!poster.isNullOrEmpty()) {
                AsyncImage(model = poster, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
        }
        return
    }

    val exo = player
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
    LaunchedEffect(isActive, paused, scrubbing) { exo.playWhenReady = isActive && !paused && !scrubbing }
    LaunchedEffect(muted) { exo.volume = if (muted) 0f else 1f }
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

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    this.player = exo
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
