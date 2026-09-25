package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Text pill marking an automated (bot) account, placed right after the display
 * name and any tier/verified badge. [label] is the resolved badge text from the
 * model (`badgeLabel`, `authorBadgeLabel`, `actorBadgeLabel`); null or blank
 * draws nothing, so call sites pass it unconditionally. Same look as the
 * "Author" and "Organization" pills; keep in sync with iOS `BotBadge.swift` and
 * web `BotBadge.tsx`.
 *
 * [onMedia] swaps to white-on-translucent for names drawn over video.
 */
@Composable
fun BotBadge(
    label: String?,
    modifier: Modifier = Modifier,
    fontSize: Int = 10,
    onMedia: Boolean = false,
) {
    if (label.isNullOrBlank()) return
    val colors = LokipsTheme.colors
    Text(
        label,
        style = LokipsType.sans(fontSize, FontWeight.SemiBold),
        color = if (onMedia) Color.White else colors.muted,
        maxLines = 1,
        softWrap = false,
        modifier = modifier
            .clearAndSetSemantics { contentDescription = "$label account" }
            .clip(LokipsShapes.pill)
            .background(if (onMedia) Color.White.copy(alpha = 0.2f) else colors.hover)
            .padding(horizontal = 6.dp, vertical = 1.dp),
    )
}
