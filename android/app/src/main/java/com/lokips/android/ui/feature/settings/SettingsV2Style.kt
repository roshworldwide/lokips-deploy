package com.lokips.android.ui.feature.settings

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.automirrored.outlined.VolumeOff
import androidx.compose.material.icons.outlined.Accessibility
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.AlternateEmail
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BrightnessMedium
import androidx.compose.material.icons.outlined.BugReport
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.GppMaybe
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MenuBook
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.PanTool
import androidx.compose.material.icons.outlined.Rule
import androidx.compose.material.icons.outlined.SmartDisplay
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import com.lokips.android.ui.components.LokipsIcons
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Settings & Privacy tokens (handoff item 1, A3.1). These are the design's own
 * values rather than `LokipsColors`: the settings page sits on a cool grey page
 * with white groups, which the feed's pure-white palette does not have.
 */
@Immutable
class SettingsColors(
    val page: Color,
    val group: Color,
    val searchField: Color,
    val divider: Color,
    val pressed: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val icon: Color,
    val accent: Color,
    val accentText: Color,
    val accentWash: Color,
    val danger: Color,
    val success: Color,
    /** The off track of a switch. Not in A3.1; the design shows a soft grey in both themes. */
    val switchOff: Color,
)

private val SettingsLight = SettingsColors(
    page = Color(0xFFF4F6F9),
    group = Color(0xFFFFFFFF),
    searchField = Color(0xFFE9EDF2),
    divider = Color(0xFFE3E8EF),
    pressed = Color(0xFFEEF2F7),
    textPrimary = Color(0xFF122033),
    textSecondary = Color(0xFF5B6B80),
    icon = Color(0xFF122033),
    accent = Color(0xFF1565F0),
    accentText = Color(0xFF1565F0),
    accentWash = Color(0xFF1565F0).copy(alpha = 0.10f),
    danger = Color(0xFFC62F35),
    success = Color(0xFF1F8A4C),
    switchOff = Color(0xFFD5DBE4),
)

private val SettingsDark = SettingsColors(
    page = Color(0xFF0C1424),
    group = Color(0xFF1A2333),
    searchField = Color(0xFF1A2333),
    divider = Color(0xFF263247),
    pressed = Color(0xFF222D40),
    textPrimary = Color(0xFFF2F5F9),
    textSecondary = Color(0xFF9AA8BA),
    icon = Color(0xFFF2F5F9),
    accent = Color(0xFF1565F0),
    accentText = Color(0xFF5B9BFF),
    accentWash = Color(0xFF5B9BFF).copy(alpha = 0.14f),
    danger = Color(0xFFFF5C61),
    success = Color(0xFF4CC38A),
    switchOff = Color(0xFF3A465B),
)

internal val settingsColors: SettingsColors
    @Composable get() = if (LokipsTheme.colors.isDark) SettingsDark else SettingsLight

/**
 * The schema's icon names (A9). Android draws Material's closest outline where
 * the app's own lucide set (`LokipsIcons`) has no shape yet; Drops, Reply and
 * the message bubble are the app's own.
 */
internal fun settingsIcon(name: String?): ImageVector? = when (name) {
    "lock" -> Icons.Outlined.Lock
    "drops" -> LokipsIcons.Drops
    "message" -> Icons.Outlined.Forum
    "at" -> Icons.Outlined.AlternateEmail
    "reply" -> LokipsIcons.Reply
    "hand" -> Icons.Outlined.PanTool
    "sparkles" -> Icons.Outlined.AutoAwesome
    "bell" -> Icons.Outlined.Notifications
    "book" -> Icons.Outlined.MenuBook
    "layers" -> Icons.Outlined.Layers
    "volume_x" -> Icons.AutoMirrored.Outlined.VolumeOff
    "play" -> Icons.Outlined.SmartDisplay
    "drive" -> Icons.Outlined.Storage
    "contrast" -> Icons.Outlined.BrightnessMedium
    "accessibility" -> Icons.Outlined.Accessibility
    "shield" -> Icons.Outlined.VerifiedUser
    "flag" -> Icons.Outlined.Flag
    "shield_alert" -> Icons.Outlined.GppMaybe
    "help" -> Icons.AutoMirrored.Outlined.HelpOutline
    "support" -> LokipsIcons.MessageCircle
    "bug" -> Icons.Outlined.BugReport
    "book_text" -> Icons.Outlined.Rule
    "landmark" -> Icons.Outlined.AccountBalance
    "doc" -> Icons.Outlined.Description
    "code" -> Icons.Outlined.Code
    else -> null
}
