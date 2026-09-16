package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import kotlin.math.abs

/**
 * Avatar — port of iOS `UserAvatar`. Renders the remote image via Coil; falls
 * back to a stable colored initial-letter circle when the URL is null/blank or
 * fails to load (the image overlays the initials, so a load failure reveals
 * them again).
 *
 * This is the SOCIAL avatar: it never draws a status ring. The green
 * (Open to work) and purple (Hiring) rings were removed on 12 Sep 2026 — hire
 * status belongs to Corporate View, and Lokips social is not a job board. If
 * Corporate View ever needs one it gets its own composable, so a default can
 * never leak back onto a Lokips surface.
 */
@Composable
fun UserAvatar(
    name: String,
    imageUrl: String?,
    size: Dp = 40.dp,
    modifier: Modifier = Modifier,
) {
    val palette = listOf(
        Color(0xFF1D9BF0), // blue
        Color(0xFF00BA7C), // green
        Color(0xFFFF7A00), // orange
        Color(0xFFF91880), // pink
        Color(0xFF7856FF), // purple
        Color(0xFFF4212E), // red
        Color(0xFF00B5C9), // teal
    )
    val color = palette[abs(name.hashCode()) % palette.size]
    val initial = name.firstOrNull()?.uppercase() ?: "?"
    val separator = LokipsTheme.colors.border

    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(color.copy(alpha = 0.18f))
            .border(0.5.dp, separator, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initial,
            color = color,
            fontFamily = InterFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = (size.value * 0.42f).sp,
        )
        if (!imageUrl.isNullOrBlank()) {
            AsyncImage(
                model = imageUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(size).clip(CircleShape),
            )
        }
    }
}

