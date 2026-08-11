package com.lokips.android.ui.feature.feed

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.font.FontWeight
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** One selectable timezone in the schedule dialog. */
internal data class ScheduleZone(val id: ZoneId, val label: String)

/**
 * Curated timezone list — device default first, then ~15 majors. The full
 * `ZoneId.getAvailableZoneIds()` set (600+) is deliberately not offered.
 */
internal fun scheduleZones(device: ZoneId = ZoneId.systemDefault()): List<ScheduleZone> {
    val majors = listOf(
        "Asia/Kolkata" to "India Standard Time",
        "UTC" to "GMT / UTC",
        "America/New_York" to "US Eastern",
        "America/Chicago" to "US Central",
        "America/Denver" to "US Mountain",
        "America/Los_Angeles" to "US Pacific",
        "Europe/London" to "United Kingdom",
        "Europe/Paris" to "Central European",
        "Europe/Helsinki" to "Eastern European",
        "Asia/Dubai" to "Gulf (Dubai)",
        "Asia/Singapore" to "Singapore",
        "Asia/Tokyo" to "Japan",
        "Asia/Seoul" to "Korea",
        "Australia/Sydney" to "Australia East",
        "Pacific/Auckland" to "New Zealand",
    )
    val deviceLabel = runCatching {
        device.getDisplayName(java.time.format.TextStyle.FULL, Locale.getDefault())
    }.getOrNull() ?: device.id
    val deviceEntry = ScheduleZone(device, "$deviceLabel (device)")
    val rest = majors.mapNotNull { (id, label) ->
        val zone = runCatching { ZoneId.of(id) }.getOrNull() ?: return@mapNotNull null
        if (zone.id == device.id) null else ScheduleZone(zone, label)
    }
    return listOf(deviceEntry) + rest
}

/**
 * Schedule-post dialog — date + time + timezone. Confirms with the chosen local
 * date-time in the chosen zone converted to UTC epoch millis; past instants are
 * rejected with an inline error.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SchedulePostDialog(
    initialMillis: Long?,
    onDismiss: () -> Unit,
    onConfirm: (Long) -> Unit,
) {
    val colors = LokipsTheme.colors
    val zones = remember { scheduleZones() }
    var zone by remember { mutableStateOf(zones.first()) }
    // Default: an hour from now, rounded to the top of the hour (device zone).
    val initial = remember {
        initialMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()) }
            ?: ZonedDateTime.now().plusHours(1).withMinute(0)
    }
    var date by remember { mutableStateOf(initial.toLocalDate()) }
    val timeState = rememberTimePickerState(initialHour = initial.hour, initialMinute = initial.minute)
    var showDatePicker by remember { mutableStateOf(false) }
    var zoneMenu by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = colors.surface,
        title = { Text("Schedule post", style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                // Date row → nested date picker.
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { showDatePicker = true }
                        .padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.CalendarMonth, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                    Text(
                        date.format(DateTimeFormatter.ofPattern("EEE, MMM d, yyyy")),
                        style = LokipsType.sans(15, FontWeight.Medium),
                        color = colors.ink,
                    )
                    Icon(Icons.Filled.ArrowDropDown, null, tint = colors.muted)
                }

                TimeInput(state = timeState)

                // Timezone dropdown — device default first, then the majors.
                Box {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { zoneMenu = true }
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Outlined.Public, null, tint = colors.blue, modifier = Modifier.size(18.dp))
                        Text(zone.label, style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink, modifier = Modifier.weight(1f))
                        Icon(Icons.Filled.ArrowDropDown, null, tint = colors.muted)
                    }
                    DropdownMenu(expanded = zoneMenu, onDismissRequest = { zoneMenu = false }) {
                        zones.forEach { z ->
                            DropdownMenuItem(
                                text = { Text(z.label, color = colors.ink) },
                                onClick = { zone = z; zoneMenu = false; error = null },
                            )
                        }
                    }
                }

                error?.let { Text(it, style = LokipsType.sans(13), color = colors.error) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val millis = ZonedDateTime
                    .of(date, LocalTime.of(timeState.hour, timeState.minute), zone.id)
                    .toInstant()
                    .toEpochMilli()
                if (millis <= System.currentTimeMillis()) {
                    error = "Scheduled time must be in the future."
                } else {
                    onConfirm(millis)
                }
            }) { Text("Schedule", color = colors.blue) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel", color = colors.muted) }
        },
    )

    if (showDatePicker) {
        // DatePickerState works in UTC-midnight millis — convert both ways via UTC.
        val dateState = rememberDatePickerState(
            initialSelectedDateMillis = date.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
        )
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    dateState.selectedDateMillis?.let {
                        date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()
                        error = null
                    }
                    showDatePicker = false
                }) { Text("Done", color = colors.blue) }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) { Text("Cancel", color = colors.muted) }
            },
        ) {
            DatePicker(state = dateState)
        }
    }
}
