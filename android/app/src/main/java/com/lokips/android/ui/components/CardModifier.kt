package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Web `rounded-2xl` card surface — port of iOS `LokipsCardModifier`: 16dp
 * corners, surface fill, 1dp border, inner padding.
 */
fun Modifier.lokipsCard(padding: Dp = 16.dp): Modifier = composed {
    val colors = LokipsTheme.colors
    this
        .clip(LokipsShapes.card)
        .background(colors.surface)
        .border(1.dp, colors.border, LokipsShapes.card)
        .padding(padding)
}
