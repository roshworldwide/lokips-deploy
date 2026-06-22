package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.shape.CircleShape
import com.lokips.android.R
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** The circular Lokips brand mark — port of iOS `Image("LokipsLogo")` clipped to a circle. */
@Composable
fun BrandLogo(size: Dp, modifier: Modifier = Modifier) {
    Image(
        painter = painterResource(R.drawable.lokips_logo),
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.size(size).clip(CircleShape),
    )
}

/** "or" divider with hairlines on each side — port of iOS `orDivider`. */
@Composable
fun OrDivider(modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.weight(1f).height(1.dp).background(colors.border))
        Text("or", style = LokipsType.sans(14), color = colors.muted)
        Box(Modifier.weight(1f).height(1.dp).background(colors.border))
    }
}

/**
 * Outline social-auth button (Google / Apple) — port of iOS `socialButton`.
 * iOS uses height 48 on the landing and 44 inside Login; pass [height] to match.
 */
@Composable
fun SocialButton(
    title: String,
    icon: @Composable () -> Unit,
    height: Dp = 48.dp,
    onClick: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(height)
            .clip(LokipsShapes.pill)
            .border(1.dp, colors.border, LokipsShapes.pill)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            icon()
            Text(title, style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink)
        }
    }
}

/**
 * The Login / Signup nav bar — a leading back-or-close button and a centred brand
 * logo, mirroring the iOS `.toolbar { topBarLeading + principal }`.
 */
@Composable
fun AuthTopBar(
    leadingIsBack: Boolean,
    onLeading: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(56.dp)
            .padding(horizontal = 4.dp),
    ) {
        IconButton(onClick = onLeading, modifier = Modifier.align(Alignment.CenterStart)) {
            Icon(
                if (leadingIsBack) Icons.AutoMirrored.Filled.ArrowBack else Icons.Filled.Close,
                contentDescription = if (leadingIsBack) "Back" else "Close",
                tint = colors.ink,
            )
        }
        BrandLogo(size = 32.dp, modifier = Modifier.align(Alignment.Center))
    }
}

/**
 * Multi-colour Google "G" — Android has no bundled `GoogleG` asset and Material
 * carries no brand logos, so this draws the four-colour mark with the official
 * Google palette. Visually mirrors the iOS `Image("GoogleG")`.
 */
@Composable
fun GoogleGlyph(size: Dp = 20.dp) {
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Text("G", style = LokipsType.sans((size.value * 0.85f).toInt(), FontWeight.Bold), color = Color(0xFF4285F4))
    }
}

/**
 * Monochrome apple silhouette — Material/Compose ship no Apple brand icon, so we
 * draw it. Maps the iOS SF Symbol `apple.logo` by metaphor; tinted with the ink
 * colour so it reads in light and dark.
 */
@Composable
fun AppleGlyph(size: Dp = 18.dp) {
    val ink = LokipsTheme.colors.ink
    Canvas(Modifier.size(size)) { drawApple(ink) }
}

private fun DrawScope.drawApple(color: Color) {
    val w = size.width
    val h = size.height
    // Body: two overlapping circles approximated by a rounded blob.
    val body = Path().apply {
        addOval(Rect(Offset(w * 0.10f, h * 0.30f), Size(w * 0.42f, h * 0.62f)))
        addOval(Rect(Offset(w * 0.48f, h * 0.30f), Size(w * 0.42f, h * 0.62f)))
        addOval(Rect(Offset(w * 0.28f, h * 0.34f), Size(w * 0.44f, h * 0.58f)))
    }
    // Bite — subtract a circle from the right edge.
    val bite = Path().apply {
        addOval(Rect(Offset(w * 0.80f, h * 0.40f), Size(w * 0.30f, h * 0.30f)))
    }
    val apple = Path().apply { op(body, bite, PathOperation.Difference) }
    drawPath(apple, color)
    // Leaf / stem.
    val leaf = Path().apply {
        addOval(Rect(Offset(w * 0.50f, h * 0.08f), Size(w * 0.22f, h * 0.22f)))
    }
    drawPath(leaf, color)
}
