package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * In-place password change for a signed-in user, backed by
 * `POST /auth/change-password`.
 *
 * This replaced routing "Change password" through the OTP reset flow. That
 * flow exists for someone who has FORGOTTEN their password: it emails a code
 * and then revokes every session, so a user who simply wanted a new password
 * was mailed a code and signed out of their own phone to get one. The endpoint
 * used here verifies the current password instead and leaves the caller's
 * session intact.
 *
 * The current password is still required even though the caller already holds
 * a valid token — otherwise an unlocked phone is a permanent account takeover.
 */
@Composable
internal fun ChangePasswordDialog(
    isProcessing: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onForgotPassword: () -> Unit,
    onConfirm: (current: String, new: String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }

    // Mirrors `assertPasswordPolicy` server-side (8+ chars, a letter, and a
    // number or symbol) so the obvious rejections cost no round trip. The
    // common-password blocklist is only enforced server-side; that rejection
    // arrives as [errorMessage].
    val hasLetter = next.any { it.isLetter() }
    val hasNumberOrSymbol = next.any { !it.isLetterOrDigit() || it.isDigit() }
    val policyOk = next.length >= 8 && hasLetter && hasNumberOrSymbol
    val mismatch = confirm.isNotEmpty() && next != confirm
    val sameAsOld = next.isNotEmpty() && next == current
    val canSubmit = !isProcessing && current.isNotEmpty() && policyOk && next == confirm && !sameAsOld

    val localProblem = when {
        next.isEmpty() -> null
        next.length < 8 -> "Use at least 8 characters."
        !hasLetter -> "Include at least one letter."
        !hasNumberOrSymbol -> "Include a number or a symbol."
        sameAsOld -> "That's your current password."
        mismatch -> "Those two don't match."
        else -> null
    }

    AlertDialog(
        onDismissRequest = { if (!isProcessing) onDismiss() },
        title = {
            Text(
                "Change password",
                style = LokipsType.sans(18, FontWeight.Bold),
                color = colors.ink,
            )
        },
        text = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "You'll stay signed in on this device.",
                    style = LokipsType.sans(13, FontWeight.Normal),
                    color = colors.muted,
                )
                LokipsTextField(
                    value = current,
                    onValueChange = { current = it },
                    placeholder = "Current password",
                    isSecure = true,
                    imeAction = ImeAction.Next,
                )
                LokipsTextField(
                    value = next,
                    onValueChange = { next = it },
                    placeholder = "New password",
                    isSecure = true,
                    imeAction = ImeAction.Next,
                )
                LokipsTextField(
                    value = confirm,
                    onValueChange = { confirm = it },
                    placeholder = "Confirm new password",
                    isSecure = true,
                    imeAction = ImeAction.Done,
                )
                // The server's rejection wins over the local hint: it knows
                // about a wrong current password, which nothing here can.
                (errorMessage ?: localProblem)?.let {
                    Text(it, style = LokipsType.sans(13, FontWeight.Normal), color = colors.error)
                }
                // Someone who can't fill in the first field needs the emailed
                // code instead; without this the OTP flow is unreachable.
                Text(
                    "Forgot your current password?",
                    style = LokipsType.sans(13, FontWeight.SemiBold),
                    color = colors.blue,
                    modifier = Modifier.clickable(enabled = !isProcessing) { onForgotPassword() },
                )
            }
        },
        confirmButton = {
            TextButton(enabled = canSubmit, onClick = { onConfirm(current, next) }) {
                if (isProcessing) {
                    CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = colors.blue)
                } else {
                    Text(
                        "Change password",
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = if (canSubmit) colors.blue else colors.blueDisabled,
                    )
                }
            }
        },
        dismissButton = {
            TextButton(enabled = !isProcessing, onClick = onDismiss) {
                Text("Cancel", style = LokipsType.sans(15, FontWeight.Normal), color = colors.muted)
            }
        },
        containerColor = colors.background,
    )
}
