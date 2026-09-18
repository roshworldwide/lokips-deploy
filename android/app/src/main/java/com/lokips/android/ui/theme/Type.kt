@file:OptIn(androidx.compose.ui.text.ExperimentalTextApi::class)

package com.lokips.android.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.lokips.android.R

private fun inter(weight: FontWeight, axis: Int) =
    Font(R.font.inter, weight = weight, variationSettings = FontVariation.Settings(FontVariation.weight(axis)))

private fun mono(weight: FontWeight, axis: Int) =
    Font(R.font.jetbrains_mono, weight = weight, variationSettings = FontVariation.Settings(FontVariation.weight(axis)))

val InterFamily = FontFamily(
    inter(FontWeight.Normal, 400),
    inter(FontWeight.Medium, 500),
    inter(FontWeight.SemiBold, 600),
    inter(FontWeight.Bold, 700),
)

val JetBrainsMonoFamily = FontFamily(
    mono(FontWeight.Normal, 400),
    mono(FontWeight.Medium, 500),
    mono(FontWeight.Bold, 700),
)

object LokipsType {
    fun sans(size: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = InterFamily, fontSize = size.sp, fontWeight = weight)

    fun mono(size: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = JetBrainsMonoFamily, fontSize = size.sp, fontWeight = weight)
}

val LokipsTypography: Typography = Typography().run {
    copy(
        displayLarge = displayLarge.copy(fontFamily = InterFamily),
        displayMedium = displayMedium.copy(fontFamily = InterFamily),
        displaySmall = displaySmall.copy(fontFamily = InterFamily),
        headlineLarge = headlineLarge.copy(fontFamily = InterFamily),
        headlineMedium = headlineMedium.copy(fontFamily = InterFamily),
        headlineSmall = headlineSmall.copy(fontFamily = InterFamily),
        titleLarge = titleLarge.copy(fontFamily = InterFamily),
        titleMedium = titleMedium.copy(fontFamily = InterFamily),
        titleSmall = titleSmall.copy(fontFamily = InterFamily),
        bodyLarge = bodyLarge.copy(fontFamily = InterFamily),
        bodyMedium = bodyMedium.copy(fontFamily = InterFamily),
        bodySmall = bodySmall.copy(fontFamily = InterFamily),
        labelLarge = labelLarge.copy(fontFamily = InterFamily),
        labelMedium = labelMedium.copy(fontFamily = InterFamily),
        labelSmall = labelSmall.copy(fontFamily = InterFamily),
    )
}
