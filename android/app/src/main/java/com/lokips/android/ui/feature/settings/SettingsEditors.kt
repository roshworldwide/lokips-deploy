package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.UnfoldMore
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.lokips.android.store.BlockedAccount
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

// MARK: - Reusable rows (port of SettingsView's private row helpers)

/** Big tab heading (24pt bold) + optional muted subtitle. */
@Composable
internal fun SettingsHeading(title: String, subtitle: String? = null) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(title, style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink)
        if (subtitle != null) {
            Text(subtitle, style = LokipsType.sans(14), color = colors.muted)
        }
    }
}

/** 1dp hairline in the design's border color — port of `settingsDivider`. */
@Composable
internal fun SettingsDivider() {
    HorizontalDivider(color = LokipsTheme.colors.border)
}

/** Read-only label/value/note stack — port of `infoRow`. */
@Composable
internal fun InfoRow(label: String, value: String, note: String? = null) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(label, style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink)
        Text(value, style = LokipsType.sans(14), color = colors.muted)
        if (note != null) {
            Text(note, style = LokipsType.sans(12), color = colors.muted.copy(alpha = 0.8f))
        }
    }
}

/** Label + description with a trailing switch (+ divider below) — port of `toggleRow`. */
@Composable
internal fun ToggleRow(
    label: String,
    description: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(label, style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink)
                Text(description, style = LokipsType.sans(13), color = colors.muted)
            }
            Switch(
                checked = checked,
                onCheckedChange = onCheckedChange,
                colors = SwitchDefaults.colors(
                    checkedTrackColor = colors.blue,
                    checkedThumbColor = colors.onBrand,
                    uncheckedTrackColor = colors.hover,
                    uncheckedBorderColor = colors.border,
                    uncheckedThumbColor = colors.muted,
                ),
            )
        }
        SettingsDivider()
    }
}

/** Label + inline dropdown of (value, display) options (+ divider) — port of `selectRow`. */
@Composable
internal fun SelectRow(
    label: String,
    selection: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    val currentLabel = options.firstOrNull { it.first == selection }?.second
        ?: options.firstOrNull()?.second.orEmpty()
    Column {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(label, style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink, modifier = Modifier.weight(1f))
            Box {
                Row(
                    modifier = Modifier.clickable { open = true },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(currentLabel, style = LokipsType.sans(14, FontWeight.Medium), color = colors.blue)
                    Icon(Icons.Filled.UnfoldMore, null, tint = colors.blue, modifier = Modifier.size(14.dp))
                }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                    options.forEach { (value, display) ->
                        DropdownMenuItem(
                            text = { Text(display, color = colors.ink) },
                            onClick = { open = false; onSelect(value) },
                        )
                    }
                }
            }
        }
        SettingsDivider()
    }
}

/**
 * Compact capsule-outline action used for Edit/Save/Cancel/Change/Unblock/Unmute
 * — port of `SettingsView.pillButton` (13pt medium, 14×6 padding, 1dp stroke).
 */
@Composable
internal fun SettingsPillButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    muted: Boolean = false,
    destructive: Boolean = false,
) {
    val colors = LokipsTheme.colors
    val tint = when {
        destructive -> colors.error
        muted -> colors.ink
        else -> colors.blue
    }
    val stroke = if (muted) colors.border else tint
    Text(
        text = label,
        style = LokipsType.sans(13, FontWeight.Medium),
        color = tint,
        modifier = modifier
            .clip(LokipsShapes.pill)
            .border(1.dp, stroke, LokipsShapes.pill)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 6.dp),
    )
}

/** Filled brand capsule used for Verify/Add — port of `LokipsPillButtonStyle(.filled)`. */
@Composable
internal fun SettingsFilledPill(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val colors = LokipsTheme.colors
    Text(
        text = label,
        style = LokipsType.sans(14, FontWeight.SemiBold),
        color = colors.onBrand,
        modifier = modifier
            .clip(LokipsShapes.pill)
            .background(if (enabled) colors.blue else colors.blueDisabled)
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 18.dp, vertical = 8.dp),
    )
}

// MARK: - Content tab editors

/** The 15 AI/ML topics iOS offers in Settings → Content → Your Interests. */
internal val SettingsTopics = listOf(
    "AI Research", "Machine Learning", "Deep Learning", "NLP", "Computer Vision",
    "Robotics", "Data Science", "Neural Networks", "LLMs", "Generative AI",
    "AI Ethics", "AGI", "AI Safety", "Reinforcement Learning", "AI Tools",
)

/** Interests chip cloud — tap to add/remove; persists via [SettingsViewModel.toggleInterest]. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun InterestsSection(
    selected: Set<String>,
    onToggle: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier.padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Your Interests", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
        Text(
            "These are used to personalize your feed. Tap to add/remove.",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SettingsTopics.forEach { topic ->
                val on = selected.contains(topic)
                Text(
                    topic,
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = if (on) colors.onBrand else colors.ink,
                    modifier = Modifier
                        .clip(LokipsShapes.pill)
                        .background(if (on) colors.blue else colors.background)
                        .border(1.dp, if (on) colors.blue else colors.border, LokipsShapes.pill)
                        .clickable { onToggle(topic) }
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                )
            }
        }
    }
}

/**
 * Muted-words manager — client-side, mirrors iOS Settings → Content → Muted Words.
 * Chips with an ✕ to remove + a text field & Add button. Words lowercase on add.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MutedWordsSection(
    words: List<String>,
    onAdd: (String) -> Unit,
    onRemove: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var newWord by remember { mutableStateOf("") }
    val canAdd = newWord.trim().isNotEmpty()

    fun commit() {
        if (canAdd) {
            onAdd(newWord)
            newWord = ""
        }
    }

    Column(
        modifier = Modifier.padding(top = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Muted Words", style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink)
        Text(
            "Posts containing these words won't appear in your feed.",
            style = LokipsType.sans(13),
            color = colors.muted,
        )
        if (words.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                words.forEach { word ->
                    Row(
                        modifier = Modifier
                            .clip(LokipsShapes.pill)
                            .background(colors.hover)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(word, style = LokipsType.sans(13), color = colors.ink)
                        Icon(
                            Icons.Filled.Close,
                            "Remove $word",
                            tint = colors.muted,
                            modifier = Modifier.size(12.dp).clickable { onRemove(word) },
                        )
                    }
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LokipsTextField(
                value = newWord,
                onValueChange = { newWord = it },
                placeholder = "Add a word...",
                imeAction = ImeAction.Done,
                modifier = Modifier.weight(1f),
            )
            SettingsFilledPill("Add", onClick = ::commit, enabled = canAdd)
        }
    }
}

// MARK: - Blocked tab

/**
 * A "Blocked Accounts" / "Muted Accounts" section — port of `accountListSection`.
 * Empty state is centered muted text; rows show avatar + name + handle + action.
 */
@Composable
internal fun AccountListSection(
    title: String,
    accounts: List<BlockedAccount>,
    actionLabel: String,
    emptyText: String,
    isMutedAction: Boolean,
    onAction: (BlockedAccount) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(title, style = LokipsType.sans(18, FontWeight.SemiBold), color = colors.ink)
        if (accounts.isEmpty()) {
            Text(
                emptyText,
                style = LokipsType.sans(14),
                color = colors.muted,
                modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
            )
        } else {
            accounts.forEach { account ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, colors.border, LokipsShapes.card)
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    UserAvatar(account.name, account.avatar, size = 40.dp)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(account.name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            BotBadge(account.badgeLabel)
                        }
                        Text("@${account.username}", style = LokipsType.sans(13), color = colors.muted)
                    }
                    SettingsPillButton(
                        actionLabel,
                        onClick = { onAction(account) },
                        muted = isMutedAction,
                        destructive = !isMutedAction,
                    )
                }
            }
        }
    }
}

// MARK: - About tab

/** A single tappable About link with a trailing chevron + bottom divider — port of `aboutLink`. */
@Composable
internal fun AboutLink(label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { onClick() }.padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(label, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.weight(1f))
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                null,
                tint = colors.muted,
                modifier = Modifier.size(18.dp),
            )
        }
        SettingsDivider()
    }
}

/** Inline name editor used by the Account tab — TextField (200dp) + Cancel/Save. */
@Composable
internal fun NameEditField(
    draft: String,
    onDraftChange: (String) -> Unit,
) {
    LokipsTextField(
        value = draft,
        onValueChange = onDraftChange,
        placeholder = "Name",
        imeAction = ImeAction.Done,
        modifier = Modifier.width(200.dp),
    )
}
