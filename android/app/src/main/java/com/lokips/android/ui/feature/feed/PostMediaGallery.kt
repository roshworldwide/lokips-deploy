package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.PlayArrow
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * A post's media — port of iOS `PostMediaGallery`: single image (fit width,
 * 16dp corners, hairline border), a swipeable 4:3 carousel with a 1/N counter
 * for multiple images, or a 16:9 video area. The video area shows the clip's
 * real first frame as its poster (Coil's `coil-video` decoder, registered on
 * the app's ImageLoader) with a small play glyph; when the feed marks this
 * post as the active autoplay target it passes [inlinePlayer] and the poster
 * is swapped for a live, muted, looping ExoPlayer surface.
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
fun PostMediaGallery(
    media: List<String>,
    isVideo: Boolean,
    modifier: Modifier = Modifier,
    // Tapping the video area itself (not the rest of the card) — used by the
    // feed to open the reels player positioned on this video. Null = inert.
    onVideoClick: (() -> Unit)? = null,
    // Feed autoplay: the shared feed-level player, non-null ONLY while this
    // post is the predominant visible video. Null (the default — previews,
    // screenshot tests, detail screen) renders the poster frame instead.
    inlinePlayer: Player? = null,
) {
    val colors = LokipsTheme.colors
    val frame = Modifier
        .fillMaxWidth()
        .padding(horizontal = 16.dp)
        .clip(RoundedCornerShape(16.dp))

    when {
        isVideo && media.isNotEmpty() -> {
            Box(
                modifier = modifier
                    .then(frame)
                    .background(Color.Black)
                    .aspectRatio(16f / 9f),
                contentAlignment = Alignment.Center,
            ) {
                if (inlinePlayer != null && !LocalInspectionMode.current) {
                    // Live inline surface — controller-less; taps fall through to
                    // the overlay below, which keeps the tap → Reels navigation.
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                useController = false
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                                setBackgroundColor(android.graphics.Color.BLACK)
                            }
                        },
                        update = { view -> view.player = inlinePlayer },
                        onRelease = { view -> view.player = null },
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    // Poster: the video's decoded first frame (coil-video).
                    AsyncImage(
                        model = media[0],
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Icon(Icons.Filled.PlayArrow, "Play video", tint = Color.White, modifier = Modifier.size(24.dp))
                }
                if (onVideoClick != null) {
                    Box(Modifier.matchParentSize().clickable { onVideoClick() })
                }
                // Mute / unmute toggle — lower-LEFT corner while this card is
                // the live autoplaying video (client 2026-09-21; web matches).
                // Sits ABOVE the tap-through overlay so it toggles sound
                // instead of opening Reels.
                if (inlinePlayer != null && !LocalInspectionMode.current) {
                    var muted by remember { mutableStateOf(inlinePlayer.volume == 0f) }
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(8.dp)
                            .size(32.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.65f))
                            .clickable {
                                muted = !muted
                                inlinePlayer.volume = if (muted) 0f else 1f
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            if (muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                            contentDescription = if (muted) "Unmute" else "Mute",
                            tint = Color.White,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }

        media.size == 1 -> {
            AsyncImage(
                model = media[0],
                contentDescription = null,
                contentScale = ContentScale.FillWidth,
                modifier = modifier
                    .then(frame)
                    .border(0.5.dp, colors.border, RoundedCornerShape(16.dp)),
            )
        }

        media.size > 1 -> {
            val pager = rememberPagerState(pageCount = { media.size })
            Box(modifier = modifier.then(frame).border(0.5.dp, colors.border, RoundedCornerShape(16.dp))) {
                HorizontalPager(state = pager, modifier = Modifier.aspectRatio(4f / 3f)) { page ->
                    AsyncImage(
                        model = media[page],
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                Text(
                    text = "${pager.currentPage + 1}/${media.size}",
                    style = LokipsType.sans(12, FontWeight.SemiBold),
                    color = Color.White,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(10.dp)
                        .clip(RoundedCornerShape(50))
                        .background(Color.Black.copy(alpha = 0.55f))
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
        }
    }
}
