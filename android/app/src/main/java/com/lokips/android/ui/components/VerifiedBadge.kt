package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.UserType

/**
 * Verified checkmark — port of iOS `VerifiedBadge`. Color by account type:
 * company → amber (#F5A623), individual/club → brand blue (#1D9BF0).
 */
@Composable
fun VerifiedBadge(
    userType: UserType = UserType.INDIVIDUAL,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    val fill = when (userType) {
        UserType.COMPANY -> Color(0xFFF5A623)
        else -> Color(0xFF1D9BF0)
    }
    Box(
        modifier = modifier.size(size).clip(CircleShape).background(fill),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = Icons.Filled.Check,
            contentDescription = "Verified",
            tint = Color.White,
            modifier = Modifier.size(size * 0.7f),
        )
    }
}
