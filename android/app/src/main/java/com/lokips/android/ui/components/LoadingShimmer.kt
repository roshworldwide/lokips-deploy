package com.lokips.android.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme

/** Horizontal shimmer sweep — port of iOS `ShimmerModifier` / `.shimmer()`. */
fun Modifier.shimmer(): Modifier = composed {
    val transition = rememberInfiniteTransition(label = "shimmer")
    val progress by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1400, easing = LinearEasing), RepeatMode.Restart),
        label = "progress",
    )
    drawWithContent {
        drawContent()
        val width = size.width
        val sweep = width * 1.5f
        val start = -sweep + progress * (width + sweep)
        drawRect(
            brush = Brush.horizontalGradient(
                colors = listOf(Color.Transparent, Color.White.copy(alpha = 0.35f), Color.Transparent),
                startX = start,
                endX = start + sweep,
            ),
        )
    }
}

/** Skeleton row approximating a post card while the feed loads — port of `PostCardSkeleton`. */
@Composable
fun PostCardSkeleton(modifier: Modifier = Modifier) {
    val base = LokipsTheme.colors.muted.copy(alpha = 0.15f)
    Row(
        modifier = modifier.fillMaxWidth().padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(40.dp).clip(CircleShape).background(base).shimmer())
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.width(120.dp).height(12.dp).clip(LokipsShapes.pill).background(base).shimmer())
                Box(Modifier.width(64.dp).height(10.dp).clip(LokipsShapes.pill).background(base).shimmer())
            }
            Box(Modifier.fillMaxWidth().height(14.dp).clip(LokipsShapes.pill).background(base).shimmer())
            Box(Modifier.width(200.dp).height(14.dp).clip(LokipsShapes.pill).background(base).shimmer())
        }
    }
}
