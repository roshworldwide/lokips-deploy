package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.AccountLeaveReasons
import com.lokips.android.ui.theme.LokipsType
import com.lokips.android.ui.theme.LokipsTheme

/**
 * Danger-zone dialogs — deactivate (reversible) and delete (31-day grace),
 * client spec 2026-08-24.
 *
 * Both collect a required reason and re-confirm the password; delete adds a
 * second confirmation. Amber carries the reversible action, red the permanent
 * one, matching web and iOS.
 */

private val Amber = Color(0xFFFFA500)
private val Danger = Color(0xFFEF4444)

@Composable
private fun ConsequenceBox(tint: Color, title: String, items: List<String>) {
    val colors = LokipsTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(tint.copy(alpha = 0.06f))
            .border(1.dp, tint.copy(alpha = 0.25f), RoundedCornerShape(10.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(title, style = LokipsType.sans(12, FontWeight.Bold), color = tint)
        items.forEach { item ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("•", style = LokipsType.sans(12), color = tint.copy(alpha = 0.7f))
                Text(item, style = LokipsType.sans(12), color = colors.ink)
            }
        }
    }
}

@Composable
private fun ReasonAndPassword(
    prompt: String,
    options: List<Pair<String, String>>,
    reason: String,
    onReason: (String) -> Unit,
    otherText: String,
    onOtherText: (String) -> Unit,
    password: String,
    onPassword: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("$prompt *", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        options.forEach { (value, label) ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 44.dp)
                    .clickable { onReason(value) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                RadioButton(selected = reason == value, onClick = { onReason(value) })
                Text(label, style = LokipsType.sans(14), color = colors.ink)
            }
        }
        if (reason == "other") {
            OutlinedTextField(
                value = otherText,
                onValueChange = onOtherText,
                placeholder = { Text("Tell us more…", style = LokipsType.sans(13)) },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Text(
            "Confirm your password *",
            style = LokipsType.sans(12, FontWeight.SemiBold),
            color = colors.muted,
            modifier = Modifier.padding(top = 8.dp),
        )
        OutlinedTextField(
            value = password,
            onValueChange = onPassword,
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            placeholder = { Text("Enter your password", style = LokipsType.sans(13)) },
            modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
        )
    }
}

/** Reversible hide. Confirms once, per the spec. */
@Composable
fun DeactivateAccountDialog(
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onConfirm: (reason: String, otherText: String?, password: String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var reason by remember { mutableStateOf("") }
    var otherText by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirming by remember { mutableStateOf(false) }
    val ready = reason.isNotEmpty() && password.isNotEmpty() &&
        (reason != "other" || otherText.isNotBlank())

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                if (confirming) "Are you sure?" else "Deactivate your Lokips account?",
                style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink,
            )
        },
        text = {
            if (confirming) {
                Text("You can reactivate anytime by logging back in.",
                    style = LokipsType.sans(14), color = colors.muted)
            } else {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Text("Your account will be hidden until you log back in.",
                        style = LokipsType.sans(13), color = colors.muted)
                    ConsequenceBox(
                        tint = Amber,
                        title = "What happens when you deactivate:",
                        items = listOf(
                            "Your profile, posts, tools & projects become hidden",
                            "Your @username is preserved",
                            "Your comments show as \"Deactivated User\"",
                            "You disappear from followers' lists",
                            "Active ad campaigns will pause",
                            "You can reactivate anytime by logging in",
                        ),
                    )
                    ReasonAndPassword(
                        prompt = "Why are you deactivating?",
                        options = AccountLeaveReasons.deactivate,
                        reason = reason, onReason = { reason = it },
                        otherText = otherText, onOtherText = { otherText = it },
                        password = password, onPassword = { password = it },
                    )
                    if (error != null) {
                        Text(error, style = LokipsType.sans(13), color = Danger)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = if (confirming) !busy else ready,
                onClick = {
                    if (confirming) {
                        onConfirm(reason, otherText.takeIf { reason == "other" }, password)
                    } else {
                        confirming = true
                    }
                },
            ) {
                if (busy) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                } else {
                    Text(if (confirming) "Yes, Deactivate" else "Deactivate",
                        style = LokipsType.sans(14, FontWeight.Bold), color = Amber)
                }
            }
        },
        dismissButton = {
            TextButton(onClick = { if (confirming) confirming = false else onDismiss() }) {
                Text("Cancel", style = LokipsType.sans(14), color = colors.muted)
            }
        },
    )
}

/** Permanent after a 31-day grace period. Confirms TWICE, per the spec. */
@Composable
fun DeleteAccountDialog(
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onConfirm: (reason: String, otherText: String?, password: String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var reason by remember { mutableStateOf("") }
    var otherText by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var step by remember { mutableStateOf(0) }
    val ready = reason.isNotEmpty() && password.isNotEmpty() &&
        (reason != "other" || otherText.isNotBlank())

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                when (step) {
                    0 -> "Delete your Lokips account permanently?"
                    1 -> "Delete in 31 days?"
                    else -> "Are you absolutely sure?"
                },
                style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink,
            )
        },
        text = {
            when (step) {
                1 -> Text("This will permanently delete your account in 31 days. Continue?",
                    style = LokipsType.sans(14), color = colors.muted)
                2 -> Text("After 31 days everything is removed and cannot be recovered.",
                    style = LokipsType.sans(14), color = colors.muted)
                else -> Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    ConsequenceBox(
                        tint = Danger,
                        title = "This action is PERMANENT after 31 days",
                        items = listOf(
                            "You have 31 days to change your mind",
                            "During the grace period your account behaves as deactivated",
                            "After 31 days, all data is permanently deleted",
                            "Your @username will NEVER be reusable",
                            "You will lose all posts and comments",
                            "You will lose all tools you published",
                            "You will lose all followers and followings",
                            "You will lose all ad campaigns and their data",
                        ),
                    )
                    ReasonAndPassword(
                        prompt = "Why are you deleting your account?",
                        options = AccountLeaveReasons.delete,
                        reason = reason, onReason = { reason = it },
                        otherText = otherText, onOtherText = { otherText = it },
                        password = password, onPassword = { password = it },
                    )
                    if (error != null) {
                        Text(error, style = LokipsType.sans(13), color = Danger)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = if (step == 0) ready else !busy,
                onClick = {
                    when (step) {
                        0 -> step = 1
                        1 -> step = 2
                        else -> onConfirm(reason, otherText.takeIf { reason == "other" }, password)
                    }
                },
            ) {
                if (busy) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                } else {
                    Text(
                        when (step) {
                            0 -> "Delete My Account"
                            1 -> "Yes, Delete"
                            else -> "Yes, delete my account"
                        },
                        style = LokipsType.sans(14, FontWeight.Bold), color = Danger,
                    )
                }
            }
        },
        dismissButton = {
            TextButton(onClick = { if (step > 0) step = 0 else onDismiss() }) {
                Text("Cancel", style = LokipsType.sans(14), color = colors.muted)
            }
        },
    )
}
