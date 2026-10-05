package com.lokips.android.ui.feature.messages

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Videocam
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.lokips.android.core.common.ClipFrames
import com.lokips.android.core.common.MediaAspect
import com.lokips.android.ui.theme.LokipsType

/*
 * The pieces the Send screen's preview and the chat's share card have in
 * common (share spec v2 S3/S4/S9/S12, Blank 67 P-g). Both put the SAME two
 * overlays on the media — the author pill lower-right, the media-type badge
 * upper-right — and both shape their box from the media's own aspect, so the
 * overlays always sit ON the picture rather than on letterbox bars.
 */

/**
 * The shape a share box takes: the media's `width / height`, clamped to
 * 9:16 … 16:9 (the feed card's clamp, [MediaAspect.feedCardAspect]) so a
 * panorama or a sliver can't make a box screens tall. Null while unknown.
 */
internal fun shareAspect(width: Int?, height: Int?): Float? =
    if (width == null || height == null) null else MediaAspect.feedCardAspect(width, height)

/**
 * The still of a shared post's first media item. A photo is the image itself;
 * a clip is a FRAME of the clip, pulled by [ClipFrames] — never the .mp4 handed
 * to the image loader, whose video decoder downloads the whole file to draw
 * one frame (a black card on a slow network, megabytes per chat row).
 *
 * [onSize] reports the still's intrinsic size once it is known, so a box with
 * no server `mediaMeta` can still take the media's shape (measure-on-load).
 * Headless renders only read frames already in memory.
 */
@Composable
internal fun SharedMediaStill(
    url: String?,
    isVideo: Boolean,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Fit,
    onSize: (width: Int, height: Int) -> Unit = { _, _ -> },
) {
    if (url.isNullOrBlank()) return
    if (!isVideo) {
        AsyncImage(
            model = url,
            contentDescription = null,
            // Fit, never crop — the media rule (MediaAspect) applies here too.
            contentScale = contentScale,
            onSuccess = { state -> onSize(state.result.image.width, state.result.image.height) },
            modifier = modifier,
        )
        return
    }
    val context = LocalContext.current
    val inspection = LocalInspectionMode.current
    var frame by remember(url) { mutableStateOf(ClipFrames.cached(url)) }
    LaunchedEffect(url) {
        if (frame == null && !inspection) frame = ClipFrames.load(context, url)
    }
    frame?.let { bitmap ->
        LaunchedEffect(bitmap) { onSize(bitmap.width, bitmap.height) }
        Image(
            bitmap = remember(bitmap) { bitmap.asImageBitmap() },
            contentDescription = null,
            contentScale = contentScale,
            modifier = modifier,
        )
    }
}

/** Upper-right on the media: a small dark circle with a video camera or a photo glyph. */
@Composable
internal fun MediaTypeBadge(isVideo: Boolean, size: Dp, modifier: Modifier = Modifier) {
    Box(
        modifier.size(size).clip(CircleShape).background(Color.Black.copy(alpha = 0.6f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            if (isVideo) Icons.Filled.Videocam else Icons.Filled.Image,
            contentDescription = if (isVideo) "Video" else "Photo",
            tint = Color.White,
            modifier = Modifier.size(size * 0.54f),
        )
    }
}

/** Lower-right on the media: the post author's avatar and @handle on a dark capsule. */
@Composable
internal fun AuthorHandlePill(
    handle: String,
    avatarUrl: String?,
    modifier: Modifier = Modifier,
    avatarSize: Dp = 18.dp,
    fontSize: Int = 12,
) {
    Row(
        modifier
            .clip(RoundedCornerShape(50))
            .background(Color.Black.copy(alpha = 0.55f))
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AsyncImage(
            model = avatarUrl,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(avatarSize).clip(CircleShape).background(Color.White.copy(alpha = 0.25f)),
        )
        Spacer(Modifier.size(5.dp))
        Text(
            "@$handle",
            style = LokipsType.sans(fontSize, FontWeight.SemiBold),
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
