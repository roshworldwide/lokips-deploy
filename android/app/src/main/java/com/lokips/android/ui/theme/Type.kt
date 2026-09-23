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

// Inter (sans) + JetBrains Mono — the exact variable TTFs the iOS app bundles.
// On API 26+ the `wght` axis gives true weights; on 24–25 Compose synthesizes
// (faux) weights, which is acceptable and only affects the two oldest API levels.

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

/**
 * Mirrors iOS `LokipsFont.sans(_:_:)` / `.mono(_:_:)`: ad-hoc size+weight styles
 * used inline across the UI (e.g. `style = LokipsType.sans(15, FontWeight.Bold)`).
 */
object LokipsType {
    fun sans(size: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = InterFamily, fontSize = size.sp, fontWeight = weight)

    fun mono(size: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = JetBrainsMonoFamily, fontSize = size.sp, fontWeight = weight)
}

/** Material3 typography defaulted to Inter so stray Material text never falls back to Roboto. */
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
