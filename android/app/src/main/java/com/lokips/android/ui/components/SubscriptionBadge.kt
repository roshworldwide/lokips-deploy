package com.lokips.android.ui.components

import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.SubscriptionTier

/**
 * Crown badge for paid tiers — port of iOS `SubscriptionBadge`:
 * Portfolio → gold, Bureaucrat → red, nothing for free.
 *
 * TODO(design): swap WorkspacePremium for a true crown glyph in Phase 5 (no
 * exact crown in Material icons; this is the closest "premium" metaphor).
 */
@Composable
fun SubscriptionBadge(
    tier: SubscriptionTier,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    val color = when (tier) {
        SubscriptionTier.PORTFOLIO -> Color(0xFFF5A623)
        SubscriptionTier.BUREAUCRAT -> Color(0xFFE53935)
        else -> return
    }
    Icon(
        imageVector = Icons.Filled.WorkspacePremium,
        contentDescription = "Subscriber",
        tint = color,
        modifier = modifier.size(size),
    )
}
