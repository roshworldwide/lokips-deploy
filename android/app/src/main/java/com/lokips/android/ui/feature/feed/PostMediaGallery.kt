package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * A post's media — port of iOS `PostMediaGallery`: single image (fit width,
 * 16dp corners, hairline border), a swipeable 4:3 carousel with a 1/N counter
 * for multiple images, or a 16:9 video play-placeholder (tap the card to open
 * the player — real ExoPlayer lands in the Videos feature, Phase 4).
 */
@Composable
fun PostMediaGallery(
    media: List<String>,
    isVideo: Boolean,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    val frame = Modifier
        .fillMaxWidth()
        .padding(horizontal = 16.dp)
        .clip(RoundedCornerShape(16.dp))

    when {
        isVideo && media.isNotEmpty() -> {
            Box(
                modifier = modifier.then(frame).background(Color.Black).aspectRatio(16f / 9f),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.PlayArrow, "Play video", tint = Color.White, modifier = Modifier.size(48.dp))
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
