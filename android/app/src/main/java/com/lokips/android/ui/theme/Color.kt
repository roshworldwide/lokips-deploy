package com.lokips.android.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/**
 * Lokips color tokens — a 1:1 port of iOS `DesignSystem.swift` (which itself
 * mirrors the web `src/index.css` literal X-style palette). Light + dark.
 *
 * iOS resolves these as `UIColor` dynamic providers; on Android we hold two
 * immutable sets and swap them via a CompositionLocal in [LokipsTheme].
 */
@Immutable
data class LokipsColors(
    val blue: Color,
    val blueDisabled: Color,
    val ink: Color,
    val muted: Color,
    val background: Color,
    val surface: Color,
    val border: Color,
    val hover: Color,
    val error: Color,
    val success: Color,
    val like: Color,
    /** White text on a filled brand button. */
    val onBrand: Color,
    val isDark: Boolean,
)

val LokipsLightColors = LokipsColors(
    blue = Color(0xFF1D9BF0),
    blueDisabled = Color(0xFF8ECDF8),
    ink = Color(0xFF0F1419),
    muted = Color(0xFF536471),
    background = Color(0xFFFFFFFF),
    surface = Color(0xFFFFFFFF),
    border = Color(0xFFCFD9DE),
    hover = Color(0xFFEFF3F4),
    error = Color(0xFFF4212E),
    success = Color(0xFF00BA7C),
    like = Color(0xFFF91880),
    onBrand = Color(0xFFFFFFFF),
    isDark = false,
)

val LokipsDarkColors = LokipsColors(
    blue = Color(0xFF1D9BF0),
    blueDisabled = Color(0xFF0F4C75),
    ink = Color(0xFFE7E9EA),
    muted = Color(0xFF71767B),
    background = Color(0xFF000000),
    surface = Color(0xFF16181C),
    border = Color(0xFF2F3336),
    hover = Color(0xFF16181C),
    error = Color(0xFFF4212E),
    success = Color(0xFF00BA7C),
    like = Color(0xFFF91880),
    onBrand = Color(0xFFFFFFFF),
    isDark = true,
)
