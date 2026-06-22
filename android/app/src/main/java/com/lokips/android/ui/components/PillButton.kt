package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Mirrors iOS `LokipsPillButtonStyle.Kind`. */
enum class PillKind { FILLED, OUTLINE, OUTLINE_BRAND }

/**
 * Web "rounded-full" pill button — port of `LokipsPillButtonStyle`. Built on a
 * plain Box (not Material Button) so no default elevation/ripple chrome fights
 * the design. Pressed state dims to 0.85 opacity like the iOS style.
 */
@Composable
fun LokipsPillButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: PillKind = PillKind.FILLED,
    enabled: Boolean = true,
    height: Dp = 48.dp,
    fontSize: Int = 15,
) {
    val colors = LokipsTheme.colors
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()

    val background = when (kind) {
        PillKind.FILLED -> if (enabled) colors.blue else colors.blueDisabled
        PillKind.OUTLINE, PillKind.OUTLINE_BRAND -> Color.Transparent
    }
    val foreground = when (kind) {
        PillKind.FILLED -> colors.onBrand
        PillKind.OUTLINE -> if (enabled) colors.ink else colors.muted
        PillKind.OUTLINE_BRAND -> colors.blue
    }
    val borderColor = when (kind) {
        PillKind.FILLED -> null
        PillKind.OUTLINE -> colors.border
        PillKind.OUTLINE_BRAND -> colors.blue
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(LokipsShapes.pill)
            .background(background)
            .let { if (borderColor != null) it.border(1.dp, borderColor, LokipsShapes.pill) else it }
            .alpha(if (pressed) 0.85f else 1f)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, style = LokipsType.sans(fontSize, FontWeight.Bold), color = foreground)
    }
}
