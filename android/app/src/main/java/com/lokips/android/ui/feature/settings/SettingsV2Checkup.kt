package com.lokips.android.ui.feature.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.lokips.android.store.SettingsRow
import com.lokips.android.store.SettingsStore
import com.lokips.android.ui.theme.LokipsType
import kotlinx.serialization.json.JsonPrimitive

private class CheckupStep(val title: String, val line: String, val rowIds: List<String>)

/**
 * A6.2's four steps. The rows are schema row ids, so the wording, the choices
 * and the server's `supported` list all come from the same places as the pages;
 * a row the server doesn't enforce is left out and a step with none is skipped.
 *
 * Step 4's Two-step row is the checkup's own (an "On" or a "Set up" button), and
 * Two-step has no screen in this build, so only Login alerts is listed.
 */
private val STEPS = listOf(
    CheckupStep(
        "Who sees your posts and drops",
        "Choose who can see what you share.",
        listOf("privacy.private_account", "drops.audience"),
    ),
    CheckupStep(
        "Who can contact you",
        "Choose who can message you and mention you.",
        listOf("messages.who", "mentions.who", "messages.media_from_non_followers"),
    ),
    CheckupStep(
        "How people find you",
        "Choose how people can find your profile.",
        listOf("privacy.find_by_email", "privacy.find_by_phone", "privacy.search_engines"),
    ),
    CheckupStep(
        "Keep your account secure",
        "Make it harder for anyone else to get in.",
        listOf("security.login_alerts"),
    ),
)

/**
 * Privacy Checkup (A6.2): a full-screen flow of live rows, then a summary.
 * Every row saves at once, so closing early keeps what was changed and does not
 * mark it done; only Done on the summary saves `checkup.completed_at`.
 *
 * [step] is 1-based and lives in the page stack ("checkup:2"), so a choice row
 * that opens its page and comes back lands on the same step.
 */
@Composable
internal fun PrivacyCheckup(
    step: Int,
    env: RowEnv,
    onStep: (Int) -> Unit,
    onClose: () -> Unit,
    onDone: () -> Unit,
) {
    val c = settingsColors
    val schema = env.store.schema
    val steps = STEPS.mapNotNull { s ->
        val rows = s.rowIds.mapNotNull { schema.row(it) }.filter { env.rules.rowVisible(it) }
        if (rows.isEmpty()) null else s to rows
    }
    val at = step.coerceIn(1, steps.size + 1)
    val summary = at > steps.size

    BackHandler(enabled = at > 1) { onStep(at - 1) }

    Column(Modifier.fillMaxSize()) {
        SettingsTopBar("", onClose, icon = Icons.Filled.Close, iconLabel = "Close")
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            if (!summary) {
                val (s, rows) = steps[at - 1]
                Text(
                    "Step $at of ${steps.size}",
                    modifier = Modifier.padding(top = 8.dp),
                    style = LokipsType.sans(13, FontWeight.SemiBold),
                    color = c.textSecondary,
                )
                Text(
                    s.title,
                    modifier = Modifier.padding(top = 4.dp),
                    style = LokipsType.sans(24, FontWeight.Bold),
                    color = c.textPrimary,
                )
                Text(
                    s.line,
                    modifier = Modifier.padding(top = 4.dp, bottom = 20.dp),
                    style = LokipsType.sans(15),
                    color = c.textSecondary,
                )
                GroupCard {
                    rows.forEachIndexed { i, row ->
                        if (i > 0) RowDivider(16.dp)
                        SettingsRowView(row, env)
                    }
                }
            } else {
                Text(
                    "You're all set",
                    modifier = Modifier.padding(top = 8.dp),
                    style = LokipsType.sans(24, FontWeight.Bold),
                    color = c.textPrimary,
                )
                Text(
                    "You can change these any time in Settings & Privacy.",
                    modifier = Modifier.padding(top = 4.dp, bottom = 20.dp),
                    style = LokipsType.sans(15),
                    color = c.textSecondary,
                )
                GroupCard {
                    steps.flatMap { it.second }.forEachIndexed { i, row ->
                        if (i > 0) RowDivider(16.dp)
                        SummaryRow(row, env.store)
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            if (at > 1) {
                TextButton(onClick = { onStep(at - 1) }) {
                    Text("Back", style = LokipsType.sans(16, FontWeight.SemiBold), color = c.accentText)
                }
            }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.End) {
                AccentCapsule(
                    text = if (summary) "Done" else "Next",
                    height = 50.dp,
                    minWidth = 120.dp,
                    onClick = {
                        if (summary) {
                            env.store.set("checkup.completed_at", JsonPrimitive("now"))
                            onDone()
                        } else {
                            onStep(at + 1)
                        }
                    },
                )
            }
        }
    }
}

/** An info row: the setting's title and what it is now. */
@Composable
private fun SummaryRow(row: SettingsRow, store: SettingsStore) {
    val c = settingsColors
    val key = row.key
    val value = when {
        key == null -> null
        row.kind == SettingsRow.Kind.TOGGLE -> if (store.bool(key)) "On" else "Off"
        else -> store.optionLabel(key)
    }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(row.title.orEmpty(), modifier = Modifier.weight(1f), style = LokipsType.sans(16), color = c.textPrimary)
        if (value != null) {
            Text(
                value,
                modifier = Modifier.padding(start = 12.dp),
                style = LokipsType.sans(15),
                color = c.textSecondary,
                textAlign = TextAlign.End,
            )
        }
    }
}
