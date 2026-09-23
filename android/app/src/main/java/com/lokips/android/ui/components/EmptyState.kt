package com.lokips.android.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Reusable empty-state — port of iOS `EmptyStateView`. Used by Saved, Inbox,
 * Search, Notifications, etc.
 */
@Composable
fun EmptyStateView(
    icon: ImageVector,
    title: String,
    modifier: Modifier = Modifier,
    message: String? = null,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 60.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.muted,
            modifier = Modifier.size(44.dp),
        )
        Text(
            text = title,
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = colors.ink,
            textAlign = TextAlign.Center,
        )
        if (message != null) {
            Text(
                text = message,
                style = LokipsType.sans(15),
                color = colors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 32.dp),
            )
        }
        if (actionLabel != null && onAction != null) {
            LokipsPillButton(
                text = actionLabel,
                onClick = onAction,
                kind = PillKind.OUTLINE_BRAND,
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 4.dp),
            )
        }
    }
}
