package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.lokips.android.store.DeviceSettings
import com.lokips.android.store.applyCaptionSetting

/** A feed video item must be at least this fraction on-screen to autoplay. */
private const val MIN_VISIBLE_FRACTION = 0.6f

/**
 * Tracks which video post should autoplay while scrolling the social feed: the
 * FIRST visible video item whose bounds are >= 60% inside the viewport. Backed
 * by [derivedStateOf] over the [LazyListState] layout info, so it only changes
 * (and only recomposes readers) when the winning post id actually changes.
 *
 * [videoPostIds] must be the item keys of the feed's video posts (the feed
 * keys its post items by post id).
 */
@Composable
internal fun rememberActiveVideoPostId(
    listState: LazyListState,
    videoPostIds: Set<String>,
): State<String?> = remember(listState, videoPostIds) {
    derivedStateOf {
        val info = listState.layoutInfo
        val viewportStart = info.viewportStartOffset
        val viewportEnd = info.viewportEndOffset
        info.visibleItemsInfo.firstOrNull { item ->
            val key = item.key as? String
            if (key == null || key !in videoPostIds || item.size <= 0) {
                false
            } else {
                val itemStart = item.offset
                val itemEnd = item.offset + item.size
                val visible = (minOf(itemEnd, viewportEnd) - maxOf(itemStart, viewportStart)).coerceAtLeast(0)
                visible.toFloat() / item.size.toFloat() >= MIN_VISIBLE_FRACTION
            }
        }?.key as? String
    }
}

/**
 * The ONE ExoPlayer shared by every feed card (memory: never one per card).
 * Full volume + looping + no controls; [activeVideoUrl] is the currently-active
 * post's clip (null pauses and clears). Released when the feed screen leaves
 * composition; lifecycle-aware so backgrounding the app pauses playback and
 * returning resumes it. Returns null under inspection (previews / Roborazzi).
 */
@Composable
internal fun rememberFeedVideoPlayer(activeVideoUrl: String?): Player? {
    if (LocalInspectionMode.current) return null
    val context = LocalContext.current
    val player = remember {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_ONE
            volume = 1f // Product decision: feed autoplay plays WITH sound.
            playWhenReady = true
        }
    }
    DisposableEffect(Unit) { onDispose { player.release() } }

    // Pause on app background (ON_STOP), resume on return — only if a clip is loaded.
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_STOP -> player.pause()
                Lifecycle.Event.ON_START -> if (player.currentMediaItem != null) player.play()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Autoplay and Data saver (Settings > Media and data): when they say no, nothing starts by itself
    // and the card keeps its poster. Read here so a change applies to the next video that scrolls in.
    val autoplayAllowed = DeviceSettings.autoplayAllowed(context)
    val videoUrl = activeVideoUrl.takeIf { autoplayAllowed }
    LaunchedEffect(videoUrl) {
        if (videoUrl == null) {
            player.pause()
            player.clearMediaItems()
        } else {
            player.applyCaptionSetting(context)
            player.setMediaItem(MediaItem.fromUri(videoUrl))
            player.prepare()
            player.play()
        }
    }
    return player
}
