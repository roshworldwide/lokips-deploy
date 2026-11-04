package com.lokips.android.ui.feature.search

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.core.common.ClipFrames
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.data.model.Post
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Instagram-style grid of clips (Search → Clips, and the search results' Clips
 * tab): three 9:16 tiles per row, 2dp apart, each showing the clip's first
 * frame, a clip badge top-right and its view count bottom-left over a dark
 * gradient. A tap opens the Clips player on that clip ([onOpenClip] gets the
 * post id); the viewer scrolls on from there exactly as in the Clips section.
 * Web twin: `src/components/feed/ClipGrid.tsx`.
 */
@Composable
internal fun ClipGrid(
    clips: List<Post>,
    onOpenClip: (String) -> Unit,
    modifier: Modifier = Modifier,
    state: LazyGridState = rememberLazyGridState(),
) {
    LazyVerticalGrid(
        columns = GridCells.Fixed(3),
        state = state,
        modifier = modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
        contentPadding = PaddingValues(bottom = 24.dp),
    ) {
        items(clips, key = { it.id }) { post ->
            ClipTile(post = post, onClick = { onOpenClip(post.id) })
        }
    }
}

@Composable
private fun ClipTile(post: Post, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val views = CompactNumber.format(post.impressions)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(9f / 16f)
            .background(if (colors.isDark) Color(0xFF16181C) else Color(0xFFE7E9EA))
            .clickable(onClick = onClick)
            .clearAndSetSemantics {
                val caption = post.content.take(80).trim()
                contentDescription = buildString {
                    append(if (caption.isEmpty()) "Play clip" else "Play clip: $caption")
                    append(", $views views")
                }
                role = Role.Button
            },
    ) {
        post.heroMediaUrl?.let { ClipFrame(url = it, modifier = Modifier.fillMaxSize()) }

        // Clip badge, with a soft drop shadow so it reads on a white frame.
        Box(Modifier.align(Alignment.TopEnd).padding(top = 7.dp, end = 7.dp)) {
            Icon(
                LokipsIcons.CirclePlay, null,
                tint = Color.Black.copy(alpha = 0.35f),
                modifier = Modifier.size(18.dp).offset(x = 0.5.dp, y = 1.dp),
            )
            Icon(LokipsIcons.CirclePlay, null, tint = Color.White, modifier = Modifier.size(18.dp))
        }

        // View count over a dark gradient, bottom-left.
        Box(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(44.dp)
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.55f)))),
        )
        Row(
            modifier = Modifier.align(Alignment.BottomStart).padding(start = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Icon(Icons.Outlined.PlayArrow, null, tint = Color.White, modifier = Modifier.size(16.dp))
            Text(views, style = LokipsType.sans(12, FontWeight.SemiBold), color = Color.White)
        }
    }
}

/**
 * The clip's first frame (see [ClipFrames]), cropped to fill the tile. Until it
 * arrives — or if the video can't be read — the tile's own tone shows through.
 * Headless renders (screenshot tests) only read frames already in memory.
 */
@Composable
private fun ClipFrame(url: String, modifier: Modifier) {
    val context = LocalContext.current
    val inspection = LocalInspectionMode.current
    var frame by remember(url) { mutableStateOf(ClipFrames.cached(url)?.asImageBitmap()) }
    LaunchedEffect(url) {
        if (frame == null && !inspection) frame = ClipFrames.load(context, url)?.asImageBitmap()
    }
    frame?.let {
        Image(
            bitmap = it,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = modifier,
        )
    }
}
