package com.lokips.android.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

private val LocalLokipsColors = staticCompositionLocalOf { LokipsLightColors }

object LokipsTheme {
    val colors: LokipsColors
        @Composable get() = LocalLokipsColors.current
    val shapes get() = LokipsShapes
}

@Composable
fun LokipsTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colors = if (darkTheme) LokipsDarkColors else LokipsLightColors
    val scheme = if (darkTheme) {
        darkColorScheme(
            primary = colors.blue,
            onPrimary = colors.onBrand,
            secondary = colors.blue,
            background = colors.background,
            onBackground = colors.ink,
            surface = colors.surface,
            onSurface = colors.ink,
            surfaceVariant = colors.hover,
            onSurfaceVariant = colors.muted,
            error = colors.error,
            onError = Color.White,
            outline = colors.border,
            outlineVariant = colors.border,
        )
    } else {
        lightColorScheme(
            primary = colors.blue,
            onPrimary = colors.onBrand,
            secondary = colors.blue,
            background = colors.background,
            onBackground = colors.ink,
            surface = colors.surface,
            onSurface = colors.ink,
            surfaceVariant = colors.hover,
            onSurfaceVariant = colors.muted,
            error = colors.error,
            onError = Color.White,
            outline = colors.border,
            outlineVariant = colors.border,
        )
    }

    CompositionLocalProvider(LocalLokipsColors provides colors) {
        MaterialTheme(
            colorScheme = scheme,
            typography = LokipsTypography,
            shapes = LokipsMaterialShapes,
            content = content,
        )
    }
}
