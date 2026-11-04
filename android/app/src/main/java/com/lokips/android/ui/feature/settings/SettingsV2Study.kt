package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.MenuBook
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.store.SettingsRow
import com.lokips.android.store.StudyMode
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import java.time.Instant
import java.time.LocalTime
import java.time.ZonedDateTime

/*
 * Study mode (handoff item 1, A5.11 and A6.9). The server holds pushes while it is on
 * (`pushAllowedBySettings`); these two custom rows are how the person turns it on and
 * sets the hours. The rules for "is it on right now" are `StudyMode` (store), which
 * mirrors the server's `studyActive`, so the card says "On" exactly when pushes are held.
 */

/** Start now's three choices: hours, or null for "until I turn it off". */
private val START_CHOICES: List<Pair<Int?, String>> = listOf(
    1 to "For 1 hour",
    2 to "For 2 hours",
    null to "Until I turn it off",
)

private val DAY_LETTERS = listOf("M", "T", "W", "T", "F", "S", "S")

/**
 * `study_status` (A6.9): "Off", "On until 18:30" or "Scheduled · Weekdays 09:00–17:00",
 * with Start now or End now. End now inside a scheduled period ends it for today only
 * (`study.skip_until`); if a Start now is also running it is cleared too.
 */
@Composable
internal fun StudyStatusCard(env: RowEnv) {
    val c = settingsColors
    val store = env.store
    // The words depend on the clock, so look again every half minute: "On until 17:00" ends on time.
    var now by remember { mutableStateOf(ZonedDateTime.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(30_000)
            now = ZonedDateTime.now()
        }
    }
    val plan = store.studyPlan()
    val status = StudyMode.status(plan, now)
    val editable = store.canEdit("study.manual_until")
    var choosing by remember { mutableStateOf(false) }
    val on = status is StudyMode.Status.On
    val title = when (status) {
        is StudyMode.Status.On -> status.until?.let { "On until ${store.untilText(it)}" } ?: "On until you turn it off"
        StudyMode.Status.Scheduled -> "Scheduled · ${store.studyScheduleText(plan)}"
        StudyMode.Status.Off -> "Off"
    }

    Row(
        Modifier
            .fillMaxWidth()
            .clip(GROUP_SHAPE)
            .background(c.group)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(36.dp).clip(CircleShape).background(if (on) c.accent else c.accentWash),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Outlined.MenuBook, null, tint = if (on) Color.White else c.accent, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(12.dp))
        Text(
            title,
            modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
            style = LokipsType.sans(16, FontWeight.SemiBold),
            color = c.textPrimary,
        )
        Spacer(Modifier.width(12.dp))
        AccentCapsule(
            text = if (on) "End now" else "Start now",
            height = 36.dp,
            modifier = Modifier.alpha(if (editable) 1f else 0.4f),
            onClick = {
                if (!editable) return@AccentCapsule
                if (status is StudyMode.Status.On) {
                    if (status.manualUntil) store.set("study.manual_until", JsonNull)
                    status.periodEnd?.let { store.set("study.skip_until", JsonPrimitive(StudyMode.iso(it))) }
                } else {
                    choosing = true
                }
            },
        )
    }

    if (choosing) {
        StartSheet(
            onDismiss = { choosing = false },
            onPick = { hours ->
                choosing = false
                val until = StudyMode.startUntil(Instant.now(), hours)
                store.set("study.manual_until", JsonPrimitive(if (until == null) "forever" else StudyMode.iso(until)))
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StartSheet(onDismiss: () -> Unit, onPick: (hours: Int?) -> Unit) {
    val c = settingsColors
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = c.group) {
        Column(Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
            Text(
                "Start now",
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                style = LokipsType.sans(17, FontWeight.SemiBold),
                color = c.textPrimary,
            )
            START_CHOICES.forEach { (hours, label) ->
                OptionRow(SettingsRow.Option(value = label, label = label), selected = false, enabled = true) {
                    onPick(hours)
                }
            }
        }
    }
}

/**
 * `study_schedule` (A6.9): seven day chips (at least one stays on), From and To. A To
 * earlier than From runs past midnight and says so. Times go up as `HH:mm`, 24 hour;
 * the server reads them in the account's time zone, which the store keeps equal to the phone's.
 */
@Composable
internal fun StudySchedule(env: RowEnv) {
    val c = settingsColors
    val store = env.store
    val plan = store.studyPlan()
    val editable = store.canEdit("study.days")
    var editing by remember { mutableStateOf<String?>(null) }

    Column(
        Modifier.fillMaxWidth().alpha(if (editable) 1f else 0.4f).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Days", style = LokipsType.sans(14), color = c.textSecondary)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            for (day in 1..7) {
                DayChip(
                    letter = DAY_LETTERS[day - 1],
                    name = StudyMode.LONG[day - 1],
                    selected = day in plan.days,
                    enabled = editable,
                    onToggle = { picked ->
                        val next = if (picked) plan.days + day else plan.days - day
                        if (next.isEmpty()) {
                            store.showNotice("Choose at least one day.")
                        } else {
                            store.set("study.days", JsonArray(next.sorted().map { JsonPrimitive(it) }))
                        }
                    },
                )
            }
        }
        TimeRow(label = "From", value = store.clockText(plan.from), enabled = editable, onClick = { editing = "from" })
        RowDivider(0.dp)
        TimeRow(label = "To", value = store.clockText(plan.to), enabled = editable, onClick = { editing = "to" })
        if (plan.to.isBefore(plan.from)) {
            Text(
                "Ends ${store.clockText(plan.to)} the next day.",
                style = LokipsType.sans(13),
                color = c.textSecondary,
            )
        }
    }

    when (editing) {
        "from" -> ClockDialog(
            title = "From",
            initial = plan.from,
            onDismiss = { editing = null },
            onPick = {
                editing = null
                store.set("study.from", JsonPrimitive(StudyMode.hhmm(it)))
            },
        )
        "to" -> ClockDialog(
            title = "To",
            initial = plan.to,
            onDismiss = { editing = null },
            onPick = {
                editing = null
                store.set("study.to", JsonPrimitive(StudyMode.hhmm(it)))
            },
        )
    }
}

/** A 36 dp round toggle; the screen reader hears the day's name, not the letter. */
@Composable
private fun DayChip(letter: String, name: String, selected: Boolean, enabled: Boolean, onToggle: (Boolean) -> Unit) {
    val c = settingsColors
    Box(
        Modifier
            .size(36.dp)
            .clip(CircleShape)
            // `page`, not `searchField`: in dark mode that one is the same colour as the group behind the chip.
            .background(if (selected) c.accent else c.page)
            .toggleable(value = selected, enabled = enabled, role = Role.Checkbox, onValueChange = onToggle)
            .clearAndSetSemantics { contentDescription = name },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            letter,
            style = LokipsType.sans(14, FontWeight.SemiBold),
            color = if (selected) Color.White else c.textPrimary,
        )
    }
}

@Composable
private fun TimeRow(label: String, value: String, enabled: Boolean, onClick: () -> Unit) {
    val c = settingsColors
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .clickable(enabled = enabled, onClickLabel = "Change the $label time", role = Role.Button, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, modifier = Modifier.weight(1f), style = LokipsType.sans(16), color = c.textPrimary)
        Text(value, style = LokipsType.sans(16, FontWeight.Medium), color = c.accentText)
    }
}

/** A time of day, typed or tapped, in the phone's 12 or 24 hour setting. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ClockDialog(title: String, initial: LocalTime, onDismiss: () -> Unit, onPick: (LocalTime) -> Unit) {
    val state = rememberTimePickerState(initialHour = initial.hour, initialMinute = initial.minute)
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { TimeInput(state = state) },
        confirmButton = { TextButton(onClick = { onPick(LocalTime.of(state.hour, state.minute)) }) { Text("Done") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
