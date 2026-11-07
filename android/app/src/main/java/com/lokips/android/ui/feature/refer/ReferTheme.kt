package com.lokips.android.ui.feature.refer

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.ui.theme.LokipsType

/**
 * Refer & User Fest's own palette and type (pack A2).
 *
 * **Deliberately separate from [com.lokips.android.ui.theme.LokipsTheme].**
 * The section was designed against a sky-blue scheme that is not the app's
 * X-style palette, and the pack's scope list forbids touching the app theme.
 * Keeping it here means the two cannot drift into each other: nothing outside
 * this package reads these colours, and nothing in this package reads the
 * app's.
 *
 * Dark values are new (the design is light only); the layout is identical and
 * the gift box keeps its colours in both.
 */
@Immutable
data class ReferColors(
    val paper: Color,
    val surface: Color,
    val ink: Color,
    val muted: Color,
    val faint: Color,
    val line: Color,
    val blue: Color,
    val bluePressed: Color,
    val blueInk: Color,
    val blueSoft: Color,
    val blueWash: Color,
    val onBlue: Color,
    val ribbon: Color,
    val prize: Color,
    val scrim: Color,
    val isDark: Boolean,
)

private val LightReferColors = ReferColors(
    paper = Color(0xFFFFFFFF),
    surface = Color(0xFFFFFFFF),
    ink = Color(0xFF14344C),
    muted = Color(0xFF4D7390),
    faint = Color(0xFF7EA6BF),
    line = Color(0xFFC3E6F6),
    blue = Color(0xFF6EC4F8),
    bluePressed = Color(0xFF4EB4F3),
    blueInk = Color(0xFF178FC9),
    blueSoft = Color(0xFFD4F1FC),
    blueWash = Color(0xFFF3FBFE),
    onBlue = Color(0xFF083048),
    ribbon = Color(0xFFF0A202),
    prize = Color(0xFFE23B78),
    scrim = Color(0xFF14344C).copy(alpha = 0.40f),
    isDark = false,
)

private val DarkReferColors = ReferColors(
    paper = Color(0xFF0B1220),
    surface = Color(0xFF111A2B),
    ink = Color(0xFFE8EEF7),
    muted = Color(0xFF9FB0C8),
    faint = Color(0xFF6F86A3),
    line = Color(0xFF22314A),
    blue = Color(0xFF6EC4F8),
    bluePressed = Color(0xFF4EB4F3),
    blueInk = Color(0xFF6EC4F8),
    blueSoft = Color(0xFF16324A),
    blueWash = Color(0xFF0F2236),
    onBlue = Color(0xFF083048),
    ribbon = Color(0xFFF0A202),
    prize = Color(0xFFE23B78),
    scrim = Color(0xFF000000).copy(alpha = 0.60f),
    isDark = true,
)

/** Follows the phone, like the rest of the app. */
val referColors: ReferColors
    @Composable @ReadOnlyComposable
    get() = if (isSystemInDarkTheme()) DarkReferColors else LightReferColors

/**
 * A2's type scale, on the app's bundled Inter rather than Roboto.
 *
 * The pack says "system font"; that rule exists to stop the web build's
 * downloaded Manrope coming along, not to make this one section render in a
 * different face from every screen around it. Sizes, weights and spacing are
 * the pack's.
 */
object ReferType {
    val title = LokipsType.sans(30, FontWeight.SemiBold).copy(letterSpacing = (-0.5).sp)
    val heading = LokipsType.sans(18, FontWeight.SemiBold)
    val section = LokipsType.sans(16, FontWeight.SemiBold)
    val body = LokipsType.sans(16).copy(lineHeight = 26.sp)
    val small = LokipsType.sans(14)
    val smallMedium = LokipsType.sans(14, FontWeight.Medium)
    val smallSemi = LokipsType.sans(14, FontWeight.SemiBold)
    val tiny = LokipsType.sans(12, FontWeight.SemiBold)
}

// A2's corners.
val CardShape = RoundedCornerShape(28.dp)
val SheetShape = RoundedCornerShape(32.dp)
val RowShape = RoundedCornerShape(16.dp)
val ButtonShape = RoundedCornerShape(12.dp)
val ChipShape = RoundedCornerShape(percent = 50)

/** Page margins (A2): 16 at the sides, 64 at the bottom, 768 max width on tablets. */
val SidePadding = 16.dp
val BottomPadding = 64.dp
val MaxContentWidth = 768.dp
