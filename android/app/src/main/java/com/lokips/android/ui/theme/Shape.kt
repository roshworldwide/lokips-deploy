package com.lokips.android.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.ui.unit.dp

/**
 * Shape tokens ported from iOS: pill buttons (Capsule), 16dp cards/modals,
 * 4dp floating fields, 8dp simple inputs.
 */
object LokipsShapes {
    val pill = RoundedCornerShape(percent = 50)
    val card = RoundedCornerShape(16.dp)
    val field = RoundedCornerShape(4.dp)
    val input = RoundedCornerShape(8.dp)
}

val LokipsMaterialShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(24.dp),
)
