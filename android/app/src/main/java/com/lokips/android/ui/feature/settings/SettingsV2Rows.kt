package com.lokips.android.ui.feature.settings

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.NorthEast
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.lokips.android.core.analytics.Analytics
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.store.DeviceSettings
import com.lokips.android.store.SettingsGroup
import com.lokips.android.store.SettingsRow
import com.lokips.android.store.SettingsRules
import com.lokips.android.store.SettingsStore
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonPrimitive

/**
 * What a row needs from the page that draws it (handoff item 1, B5). One bag of
 * callbacks instead of a parameter per row type, so a page cannot forget to
 * hand one down — the shape of the bug that made iOS crash on every tap.
 */
internal class RowEnv(
    val store: SettingsStore,
    val rules: SettingsRules,
    val user: User?,
    val onOpenPage: (String) -> Unit,
    val onOpenChoice: (String) -> Unit,
    val onOpenScreen: (String) -> Unit,
    val onOpenUrl: (String) -> Unit,
    val onAction: (String) -> Unit,
    val onStartCheckup: () -> Unit,
)

internal val GROUP_SHAPE = RoundedCornerShape(14.dp)

/** From this font scale a row's value moves under its title (A8). */
private const val LARGE_TEXT = 1.3f

// ── Frame ───────────────────────────────────────────────────────────────────

/** The nav bar (A3.3): a round back button and the page's title, centred. */
@Composable
internal fun SettingsTopBar(
    title: String,
    onBack: () -> Unit,
    icon: ImageVector = Icons.AutoMirrored.Filled.KeyboardArrowLeft,
    iconLabel: String = "Back",
) {
    val c = settingsColors
    Box(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 12.dp)) {
        Box(
            Modifier
                .align(Alignment.CenterStart)
                .size(44.dp)
                .clip(CircleShape)
                .clickable(role = Role.Button, onClickLabel = iconLabel, onClick = onBack),
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(36.dp).clip(CircleShape).background(c.group), contentAlignment = Alignment.Center) {
                Icon(icon, iconLabel, tint = c.textPrimary, modifier = Modifier.size(22.dp))
            }
        }
        Text(
            title,
            modifier = Modifier.align(Alignment.Center).padding(horizontal = 52.dp),
            style = LokipsType.sans(17, FontWeight.SemiBold),
            color = c.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** 40 high, radius 12, with a clear button while there is text (A3.3). */
@Composable
internal fun SettingsSearchField(query: String, onQuery: (String) -> Unit, modifier: Modifier = Modifier) {
    val c = settingsColors
    Row(
        modifier.fillMaxWidth().height(40.dp).clip(RoundedCornerShape(12.dp)).background(c.searchField)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.Search, null, tint = c.textSecondary, modifier = Modifier.size(17.dp))
        Spacer(Modifier.width(8.dp))
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) {
                Text("Search settings", style = LokipsType.sans(16), color = c.textSecondary, maxLines = 1)
            }
            BasicTextField(
                value = query,
                onValueChange = onQuery,
                singleLine = true,
                textStyle = LokipsType.sans(16).copy(color = c.textPrimary),
                cursorBrush = SolidColor(c.accent),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (query.isNotEmpty()) {
            Icon(
                Icons.Filled.Close,
                "Clear search",
                tint = c.textSecondary,
                modifier = Modifier.size(18.dp).clickable(role = Role.Button) { onQuery("") },
            )
        }
    }
}

/** "You're offline…" under the search field (A3.4). */
@Composable
internal fun OfflineBanner(offline: Boolean, modifier: Modifier = Modifier) {
    if (!offline) return
    val c = settingsColors
    Text(
        "You're offline. Settings can't be changed right now.",
        modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        style = LokipsType.sans(13),
        color = c.textSecondary,
    )
}

@Composable
internal fun SectionHeader(text: String) {
    Text(
        text,
        modifier = Modifier.padding(start = 4.dp, top = 24.dp, bottom = 8.dp),
        style = LokipsType.sans(13, FontWeight.SemiBold),
        color = settingsColors.textSecondary,
    )
}

/** A hosted page's title over its groups (Privacy › Drops): bigger than a group header, so one page reads as parts. */
@Composable
internal fun SectionTitle(text: String) {
    Text(
        text,
        modifier = Modifier.padding(start = 4.dp, top = 32.dp),
        style = LokipsType.sans(20, FontWeight.Bold),
        color = settingsColors.textPrimary,
    )
}

@Composable
internal fun GroupFooter(text: String) {
    Text(
        text,
        modifier = Modifier.padding(start = 4.dp, top = 8.dp),
        style = LokipsType.sans(13),
        color = settingsColors.textSecondary,
    )
}

@Composable
internal fun RowDivider(inset: Dp) {
    HorizontalDivider(Modifier.padding(start = inset), thickness = 1.dp, color = settingsColors.divider)
}

/** Rounded group around anything that is a stack of rows. */
@Composable
internal fun GroupCard(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(modifier.fillMaxWidth().clip(GROUP_SHAPE).background(settingsColors.group)) { content() }
}

/** `pressed` fill while a finger is down, instead of a ripple (A3.3). */
@Composable
internal fun Modifier.pressable(enabled: Boolean = true, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    return this
        .background(if (pressed && enabled) settingsColors.pressed else Color.Transparent)
        .clickable(interactionSource = source, indication = null, enabled = enabled, role = Role.Button, onClick = onClick)
}

/** Fills with `accentWash`, then fades over 1.2 seconds — a search result landing on its row (A4). */
@Composable
private fun Highlight(active: Boolean, content: @Composable () -> Unit) {
    val wash = settingsColors.accentWash
    val level = remember { Animatable(0f) }
    val reduce = DeviceSettings.reduceMotion(LocalContext.current)
    LaunchedEffect(active) {
        if (active) {
            level.snapTo(1f)
            if (reduce) {
                // A8: reduce motion shows the highlight for 1.2 seconds without fading it.
                delay(1_200)
                level.snapTo(0f)
            } else {
                delay(400)
                level.animateTo(0f, tween(durationMillis = 1_200))
            }
        }
    }
    Box(Modifier.drawBehind { drawRect(wash, alpha = level.value) }) { content() }
}

@Composable
internal fun AccentCapsule(text: String, height: Dp, onClick: () -> Unit, modifier: Modifier = Modifier, minWidth: Dp = 0.dp) {
    Box(
        modifier
            .height(height)
            .widthIn(min = minWidth)
            .clip(CircleShape)
            .background(settingsColors.accent)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = LokipsType.sans(15, FontWeight.SemiBold), color = Color.White)
    }
}

// ── Groups and rows ─────────────────────────────────────────────────────────

/** One group: its header, the visible rows in a card, its footer (A3.3). Nothing when no row shows. */
@Composable
internal fun SettingsGroupView(group: SettingsGroup, env: RowEnv, highlightRow: String?, modifier: Modifier = Modifier) {
    val rows = env.rules.visibleRows(group)
    if (rows.isEmpty()) return
    // A header that only repeats the one row under it ("Privacy" over "Privacy") says nothing.
    val header = group.header?.takeIf { h ->
        h.isNotBlank() && !(rows.size == 1 && rows[0].title.equals(h, ignoreCase = true))
    }
    Column(modifier.fillMaxWidth().padding(top = if (header == null) 16.dp else 0.dp)) {
        header?.let { SectionHeader(it) }
        if (rows.all { it.kind == SettingsRow.Kind.CUSTOM }) {
            // The profile and checkup cards are cards of their own, not rows of one group.
            rows.forEachIndexed { i, row ->
                if (i > 0) Spacer(Modifier.height(12.dp))
                SettingsRowView(row, env)
            }
        } else {
            GroupCard {
                rows.forEachIndexed { i, row ->
                    if (i > 0) RowDivider(if (rows[i - 1].icon != null) 52.dp else 16.dp)
                    Highlight(row.id == highlightRow) { SettingsRowView(row, env) }
                }
            }
        }
        group.footer?.takeIf { it.isNotBlank() }?.let { GroupFooter(it) }
    }
}

@Composable
internal fun SettingsRowView(row: SettingsRow, env: RowEnv) {
    when (row.kind) {
        SettingsRow.Kind.TOGGLE -> SwitchRow(row, env)
        SettingsRow.Kind.CHOICE, SettingsRow.Kind.LINK -> LinkRow(row, env)
        SettingsRow.Kind.ACTION -> ActionRow(row, env)
        SettingsRow.Kind.INFO -> ReadOnlyRow(row, env)
        SettingsRow.Kind.CUSTOM -> when (row.component) {
            "profile_card" -> ProfileCard(env)
            "checkup_card" -> CheckupCard(env)
            "study_status" -> StudyStatusCard(env)
            "study_schedule" -> StudySchedule(env)
            else -> Unit
        }
        null -> Unit
    }
}

private fun openRow(row: SettingsRow, env: RowEnv) {
    if (row.kind == SettingsRow.Kind.CHOICE) return env.onOpenChoice(row.id)
    row.linkedPageId?.let { return env.onOpenPage(it) }
    row.linkedScreen?.let { return env.onOpenScreen(it) }
    row.linkedUrlName?.let { env.onOpenUrl(it) }
}

/** The short value before the chevron: a summary, or a choice row's current option (A2.3). */
internal fun rightValue(row: SettingsRow, env: RowEnv): String? =
    row.value?.let { env.store.valueText(it, env.user) }
        ?: if (row.kind == SettingsRow.Kind.CHOICE) row.key?.let { env.store.optionLabel(it) } else null

@Composable
private fun RowText(row: SettingsRow, color: Color, modifier: Modifier = Modifier) {
    val c = settingsColors
    Column(modifier) {
        Text(row.title.orEmpty(), style = LokipsType.sans(16), color = color)
        row.subtitle?.let {
            Text(it, style = LokipsType.sans(14), color = c.textSecondary, modifier = Modifier.padding(top = 2.dp))
        }
    }
}

/** A link row, and a choice row (which is a link row whose page is the options). */
@Composable
private fun LinkRow(row: SettingsRow, env: RowEnv) {
    val c = settingsColors
    val isChoice = row.kind == SettingsRow.Kind.CHOICE
    val enabled = !isChoice || (env.store.canEdit(row.key) && !env.rules.isDisabled(row))
    val value = rightValue(row, env)
    val stacked = value != null && LocalDensity.current.fontScale >= LARGE_TEXT
    Row(
        Modifier
            .fillMaxWidth()
            .alpha(if (enabled) 1f else 0.4f)
            .pressable(enabled) { openRow(row, env) }
            .heightIn(min = 52.dp)
            .padding(start = 16.dp, end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        settingsIcon(row.icon)?.let {
            Icon(it, null, tint = c.icon, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(14.dp))
        }
        Column(Modifier.weight(1f).padding(vertical = 12.dp)) {
            RowText(row, if (row.isDestructive) c.danger else c.textPrimary)
            // A8: at the largest text sizes the value sits under the title instead of being cut.
            if (stacked && value != null) {
                Text(value, modifier = Modifier.padding(top = 2.dp), style = LokipsType.sans(15), color = c.textSecondary)
            }
        }
        if (value != null && !stacked) {
            Text(
                value,
                modifier = Modifier.padding(start = 12.dp).widthIn(max = 150.dp),
                style = LokipsType.sans(15),
                color = c.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(6.dp))
        if (row.external == true) {
            Icon(Icons.Outlined.NorthEast, "Opens outside the app", tint = c.textSecondary, modifier = Modifier.size(16.dp))
        } else {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.textSecondary, modifier = Modifier.size(20.dp))
        }
    }
}

/** The whole row toggles the switch, and saves at once (A1.5). */
@Composable
private fun SwitchRow(row: SettingsRow, env: RowEnv) {
    val c = settingsColors
    val key = row.key ?: return
    val checked = env.store.bool(key)
    val enabled = env.store.canEdit(key) && !env.rules.isDisabled(row)
    Row(
        Modifier
            .fillMaxWidth()
            .alpha(if (enabled) 1f else 0.4f)
            .toggleable(
                value = checked,
                enabled = enabled,
                role = Role.Switch,
                onValueChange = { env.store.set(key, JsonPrimitive(it)) },
            )
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        RowText(row, c.textPrimary, Modifier.weight(1f))
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = c.accent,
                checkedBorderColor = Color.Transparent,
                uncheckedThumbColor = Color.White,
                uncheckedTrackColor = c.switchOff,
                uncheckedBorderColor = Color.Transparent,
            ),
        )
    }
}

@Composable
private fun ActionRow(row: SettingsRow, env: RowEnv) {
    val c = settingsColors
    Row(
        Modifier
            .fillMaxWidth()
            .pressable { row.action?.let { env.onAction(it) } }
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            row.title.orEmpty(),
            style = LokipsType.sans(16),
            color = if (row.isDestructive) c.danger else c.accentText,
        )
    }
}

/** Not tappable; a long press copies the value (the version, the username). */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ReadOnlyRow(row: SettingsRow, env: RowEnv) {
    val c = settingsColors
    val clipboard = LocalClipboardManager.current
    val value = row.value?.let { env.store.valueText(it, env.user) }
    val stacked = value != null && LocalDensity.current.fontScale >= LARGE_TEXT
    Row(
        Modifier
            .fillMaxWidth()
            .combinedClickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
                onLongClick = { value?.let { clipboard.setText(AnnotatedString(it)) } },
            )
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            RowText(row, c.textPrimary)
            if (stacked && value != null) {
                Text(value, modifier = Modifier.padding(top = 2.dp), style = LokipsType.sans(15), color = c.textSecondary)
            }
        }
        if (value != null && !stacked) {
            Text(
                value,
                modifier = Modifier.padding(start = 12.dp).widthIn(max = 200.dp),
                style = LokipsType.sans(15),
                color = c.textSecondary,
                textAlign = TextAlign.End,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

// ── Cards ───────────────────────────────────────────────────────────────────

/** 76 high: avatar, name with its seal and plan badge, the handle, a chevron. Opens Account (A3.3). */
@Composable
private fun ProfileCard(env: RowEnv) {
    val c = settingsColors
    val user = env.user
    Row(
        Modifier
            .fillMaxWidth()
            .height(76.dp)
            .clip(GROUP_SHAPE)
            .background(c.group)
            .pressable { env.onOpenPage("account") }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        UserAvatar(name = user?.name.orEmpty(), imageUrl = user?.avatar, size = 52.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            NameWithBadges(
                text = user?.name.orEmpty(),
                isVerified = user?.isVerified == true,
                tier = user?.subscriptionTier ?: SubscriptionTier.FREE,
                style = LokipsType.sans(17, FontWeight.SemiBold),
                color = c.textPrimary,
            )
            Text("@${user?.username.orEmpty()}", style = LokipsType.sans(14), color = c.textSecondary, maxLines = 1)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.textSecondary, modifier = Modifier.size(20.dp))
    }
}

/** Hidden once the checkup is done or this card is dismissed (the Safety and support row stays). */
@Composable
private fun CheckupCard(env: RowEnv) {
    val c = settingsColors
    Column(
        Modifier
            .fillMaxWidth()
            .clip(GROUP_SHAPE)
            .background(c.group)
            .padding(start = 16.dp, top = 8.dp, end = 4.dp, bottom = 16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).clip(CircleShape).background(c.accentWash), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.VerifiedUser, null, tint = c.accent, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(12.dp))
            Text(
                "Privacy Checkup",
                modifier = Modifier.weight(1f),
                style = LokipsType.sans(16, FontWeight.SemiBold),
                color = c.textPrimary,
            )
            IconButton(
                onClick = {
                    Analytics.track("privacy_checkup_card_dismissed")
                    env.store.set("checkup.card_dismissed", JsonPrimitive(true))
                },
                modifier = Modifier.size(44.dp),
            ) {
                Icon(Icons.Filled.Close, "Dismiss Privacy Checkup", tint = c.textSecondary, modifier = Modifier.size(18.dp))
            }
        }
        Text(
            "Choose who sees your drops, who can message you and how people find you. About 2 minutes.",
            modifier = Modifier.padding(top = 4.dp, end = 12.dp),
            style = LokipsType.sans(14),
            color = c.textSecondary,
        )
        Spacer(Modifier.height(12.dp))
        AccentCapsule("Start", height = 32.dp, onClick = env.onStartCheckup)
    }
}
