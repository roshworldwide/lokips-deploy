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

private const val MIN_VISIBLE_FRACTION = 0.6f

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

@Composable
internal fun rememberFeedVideoPlayer(activeVideoUrl: String?): Player? {
    if (LocalInspectionMode.current) return null
    val context = LocalContext.current
    val player = remember {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_ONE
            volume = 1f
            playWhenReady = true
        }
    }
    DisposableEffect(Unit) { onDispose { player.release() } }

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

    LaunchedEffect(activeVideoUrl) {
        if (activeVideoUrl == null) {
            player.pause()
            player.clearMediaItems()
        } else {
            player.setMediaItem(MediaItem.fromUri(activeVideoUrl))
            player.prepare()
            player.play()
        }
    }
    return player
}
