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

/**
 * Built from the app's own tokens ([LokipsTheme.colors], 1 Nov 2026: one design language for
 * every screen). The grouped look needs the page and the groups to differ: in light the page
 * is the `hover` grey under white groups; in dark it is the black background under `surface`.
 */
@Composable
private fun settingsPalette(): SettingsColors {
    val c = LokipsTheme.colors
    return SettingsColors(
        page = if (c.isDark) c.background else c.hover,
        group = if (c.isDark) c.surface else c.background,
        searchField = if (c.isDark) c.surface else c.hover,
        divider = c.border,
        pressed = if (c.isDark) c.border.copy(alpha = 0.5f) else c.hover,
        textPrimary = c.ink,
        textSecondary = c.muted,
        icon = c.ink,
        accent = c.blue,
        accentText = c.blue,
        accentWash = c.blue.copy(alpha = if (c.isDark) 0.14f else 0.10f),
        danger = c.error,
        success = c.success,
        switchOff = c.border,
    )
}

internal val settingsColors: SettingsColors
    @Composable get() = settingsPalette()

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
