package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.UnfoldMore
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** (value, display) reason options for the deactivate flow's required dropdown. */
internal val DeactivateReasons = listOf(
    "taking_break" to "Just taking a break",
    "too_many_notifications" to "Too many notifications",
    "privacy" to "Privacy concerns",
    "not_working" to "Something isn't working properly",
    "alternative" to "Found a similar service I prefer",
    "other" to "Other",
)

/** (value, display) reason options for the delete flow's required dropdown. */
internal val DeleteReasons = listOf(
    "privacy" to "I have privacy concerns",
    "not_getting_value" to "I'm not getting value",
    "too_many_accounts" to "I have too many accounts",
    "cant_find_people" to "I couldn't find people I know",
    "not_working" to "Something isn't working properly",
    "start_fresh" to "I want to start fresh with a new account",
    "other" to "Other",
)

/**
 * Deactivate confirmation — reversible (log back in anytime to restore). Neutral
 * (non-destructive) styling: outlined `ink`, not `error`.
 */
@Composable
internal fun DeactivateAccountDialog(
    isProcessing: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (reason: String, reasonOtherText: String?, password: String) -> Unit,
) {
    AccountLifecycleDialog(
        title = "Deactivate your account?",
        subtitle = "Your account will be hidden until you log back in.",
        whatHappensTitle = "What happens when you deactivate:",
        whatHappensBullets = listOf(
            "Your profile, posts, tools & projects become hidden",
            "Your @username is preserved",
            "Your comments show as “Deactivated User”",
            "You disappear from followers' lists",
            "Active ad campaigns will pause",
            "You can reactivate anytime by logging in",
        ),
        destructive = false,
        reasonLabel = "Why are you deactivating? *",
        reasonOptions = DeactivateReasons,
        confirmLabel = "Deactivate",
        finalConfirmTitle = "Are you sure?",
        finalConfirmBody = "You can reactivate anytime by logging back in.",
        finalConfirmLabel = "Yes, deactivate",
        isProcessing = isProcessing,
        errorMessage = errorMessage,
        onDismiss = onDismiss,
        onConfirm = onConfirm,
    )
}

/**
 * Delete confirmation — permanent after a 31-day grace period. Destructive
 * (`error`) styling throughout, with a more comprehensive loss list and a
 * second "are you absolutely sure" step, matching the higher stakes.
 */
@Composable
internal fun DeleteAccountDialog(
    isProcessing: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (reason: String, reasonOtherText: String?, password: String) -> Unit,
) {
    AccountLifecycleDialog(
        title = "Delete your account permanently?",
        subtitle = "This action is PERMANENT after 31 days. You have 31 days to change your mind — during " +
            "the grace period your account behaves as deactivated.",
        whatHappensTitle = "After 31 days you will permanently lose:",
        whatHappensBullets = listOf(
            "All posts and comments",
            "All tools you published",
            "All projects and pull requests",
            "All followers and followings",
            "All earned Lokips Credits (if any)",
            "All ad campaigns and their data",
            "All consultation history",
            "Your @username — it will never be reusable",
        ),
        destructive = true,
        reasonLabel = "Why are you deleting your account? *",
        reasonOptions = DeleteReasons,
        confirmLabel = "Delete My Account",
        finalConfirmTitle = "Are you absolutely sure?",
        finalConfirmBody = "This will permanently delete your account in 31 days. Until then you can cancel " +
            "by logging back in.",
        finalConfirmLabel = "Yes, delete my account",
        isProcessing = isProcessing,
        errorMessage = errorMessage,
        onDismiss = onDismiss,
        onConfirm = onConfirm,
    )
}

/**
 * Shared modal shell for [DeactivateAccountDialog] / [DeleteAccountDialog]: a
 * scrollable centered card (explanation → required reason dropdown → optional
 * "other" text → password) gated behind a second in-place confirmation step so
 * neither action fires from a single accidental tap.
 */
@Composable
private fun AccountLifecycleDialog(
    title: String,
    subtitle: String,
    whatHappensTitle: String,
    whatHappensBullets: List<String>,
    destructive: Boolean,
    reasonLabel: String,
    reasonOptions: List<Pair<String, String>>,
    confirmLabel: String,
    finalConfirmTitle: String,
    finalConfirmBody: String,
    finalConfirmLabel: String,
    isProcessing: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (reason: String, reasonOtherText: String?, password: String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val accent = if (destructive) colors.error else colors.ink

    var reason by remember { mutableStateOf("") }
    var reasonOtherText by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showFinalConfirm by remember { mutableStateOf(false) }

    val canSubmit = reason.isNotEmpty() &&
        (reason != "other" || reasonOtherText.isNotBlank()) &&
        password.isNotEmpty() &&
        !isProcessing

    Dialog(
        onDismissRequest = { if (!isProcessing) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.75f))
                .clickable(enabled = !isProcessing) { onDismiss() }
                .padding(20.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .clickable(enabled = false) {} // absorb taps so they don't dismiss
                    .fillMaxWidth()
                    .heightIn(max = 620.dp)
                    .clip(LokipsShapes.card)
                    .background(colors.surface)
                    .border(1.dp, colors.border, LokipsShapes.card)
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
            ) {
                Text(title, style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
                Spacer(Modifier.size(8.dp))
                Text(subtitle, style = LokipsType.sans(13), color = colors.muted)
                Spacer(Modifier.size(20.dp))

                // What-happens box
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(LokipsShapes.input)
                        .background(accent.copy(alpha = 0.06f))
                        .border(1.dp, accent.copy(alpha = 0.2f), LokipsShapes.input)
                        .padding(14.dp),
                ) {
                    Text(
                        whatHappensTitle.uppercase(),
                        style = LokipsType.sans(11, FontWeight.Bold),
                        color = accent,
                    )
                    Spacer(Modifier.size(8.dp))
                    whatHappensBullets.forEach { bullet ->
                        Row(Modifier.padding(vertical = 2.dp)) {
                            Text("•  ", style = LokipsType.sans(12), color = colors.ink.copy(alpha = 0.85f))
                            Text(bullet, style = LokipsType.sans(12), color = colors.ink.copy(alpha = 0.85f))
                        }
                    }
                }
                Spacer(Modifier.size(20.dp))

                ReasonPicker(label = reasonLabel, selection = reason, options = reasonOptions, onSelect = { reason = it })

                if (reason == "other") {
                    Spacer(Modifier.size(12.dp))
                    LokipsTextField(
                        value = reasonOtherText,
                        onValueChange = { reasonOtherText = it },
                        placeholder = "Tell us more...",
                        imeAction = ImeAction.Next,
                    )
                }

                Spacer(Modifier.size(16.dp))
                Text("Confirm your password *", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
                Spacer(Modifier.size(6.dp))
                LokipsTextField(
                    value = password,
                    onValueChange = { password = it },
                    placeholder = "Enter your password",
                    isSecure = true,
                    imeAction = ImeAction.Done,
                )

                if (errorMessage != null) {
                    Spacer(Modifier.size(10.dp))
                    Text(errorMessage, style = LokipsType.sans(13, FontWeight.Medium), color = colors.error)
                }

                Spacer(Modifier.size(22.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    TextButton(
                        onClick = onDismiss,
                        enabled = !isProcessing,
                        modifier = Modifier.weight(1f),
                    ) { Text("Cancel", color = colors.ink) }
                    TextButton(
                        onClick = { showFinalConfirm = true },
                        enabled = canSubmit,
                        modifier = Modifier.weight(1f),
                    ) {
                        if (isProcessing) {
                            CircularProgressIndicator(color = accent, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                        } else {
                            Text(confirmLabel, color = if (canSubmit) accent else colors.muted, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }

    if (showFinalConfirm) {
        AlertDialog(
            onDismissRequest = { showFinalConfirm = false },
            title = { Text(finalConfirmTitle, style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink) },
            text = { Text(finalConfirmBody, style = LokipsType.sans(15), color = colors.muted) },
            confirmButton = {
                TextButton(onClick = {
                    showFinalConfirm = false
                    onConfirm(reason, reasonOtherText.trim().takeIf { reason == "other" && it.isNotEmpty() }, password)
                }) { Text(finalConfirmLabel, color = accent, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { showFinalConfirm = false }) { Text("Cancel", color = colors.muted) }
            },
            containerColor = colors.surface,
        )
    }
}

/** Reason dropdown tailored for a nullable/unselected starting state (unlike [SelectRow]). */
@Composable
private fun ReasonPicker(
    label: String,
    selection: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }
    val currentLabel = options.firstOrNull { it.first == selection }?.second

    Column {
        Text(label, style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.muted)
        Spacer(Modifier.size(6.dp))
        Box {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(LokipsShapes.input)
                    .border(1.dp, colors.border, LokipsShapes.input)
                    .clickable { open = true }
                    .padding(horizontal = 12.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    currentLabel ?: "Select a reason...",
                    style = LokipsType.sans(15),
                    color = if (currentLabel != null) colors.ink else colors.muted,
                    modifier = Modifier.weight(1f),
                )
                Icon(Icons.Filled.UnfoldMore, null, tint = colors.muted, modifier = Modifier.size(16.dp))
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
}
