package com.lokips.android.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.material3.ripple
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Click handling for a bare tappable [androidx.compose.material3.Icon]: the
 * pressed state is a circle centred on the icon (an unbounded ripple), like an
 * IconButton's, without changing the icon's layout size. Replaces
 * `.clickable { }` on icons, whose ripple was a tight square around the glyph,
 * and `.clickable(…, indication = null)`, which gave no feedback at all.
 */
fun Modifier.iconClickable(
    radius: Dp = 20.dp,
    enabled: Boolean = true,
    onClick: () -> Unit,
): Modifier = composed {
    clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = ripple(bounded = false, radius = radius),
        enabled = enabled,
        role = Role.Button,
        onClick = onClick,
    )
}
