package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.feature.auth.ForgotPasswordScreen
import com.lokips.android.ui.feature.auth.PhoneVerifyScreen
import com.lokips.android.ui.feature.auth.ResetMode
import com.lokips.android.ui.feature.profile.nameRuleError
import com.lokips.android.ui.theme.LokipsTheme

/**
 * The old Account tab's flows, run from the new Account rows: display name, phone,
 * password (and "forgot it"), deactivate and delete. Each is a dialog over the page
 * you are on, so changing a name is a tap, a type and a tap — not a trip to another
 * settings screen. The flows, their rules and their wording are the existing ones
 * ([SettingsViewModel], [ChangePasswordDialog], [DeactivateAccountDialog],
 * [DeleteAccountDialog]); only where they open changed.
 *
 * [flow] is "name", "phone", "password", "forgot", "deactivate" or "delete". The caller composes this
 * only while a flow is running, so the view-model (and its list fetches) is not created until one is.
 */
@Composable
internal fun AccountFlows(
    flow: String,
    onFlow: (String?) -> Unit,
    onSignOut: () -> Unit,
    vm: SettingsViewModel = hiltViewModel(),
) {
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()
    var error by remember(flow) { mutableStateOf<String?>(null) }

    when (flow) {
        "name" -> NameDialog(
            initial = ui.user?.name.orEmpty(),
            onDismiss = { onFlow(null) },
            onSave = { vm.saveName(it); onFlow(null) },
        )
        "phone" -> FullScreenDialog(onDismiss = { onFlow(null) }) {
            PhoneVerifyScreen(onDone = { onFlow(null) })
        }
        "password" -> ChangePasswordDialog(
            isProcessing = ui.isChangingPassword,
            errorMessage = error,
            onDismiss = { onFlow(null) },
            onForgotPassword = { onFlow("forgot") },
            onConfirm = { current, next ->
                error = null
                vm.changePassword(
                    currentPassword = current,
                    newPassword = next,
                    onDone = { onFlow(null); toast.show("Password changed.") },
                    onError = { error = it },
                )
            },
        )
        // Someone who has forgotten their password can't supply the current one. The reset
        // revokes every session, so finishing it ends on Login rather than back here.
        "forgot" -> FullScreenDialog(onDismiss = { onFlow(null) }) {
            ForgotPasswordScreen(
                mode = ResetMode.CHANGE,
                prefillIdentifier = ui.user?.email,
                onClose = { onFlow(null) },
                onCompleted = {
                    onFlow(null)
                    toast.show("Password changed. Please sign in again.")
                    onSignOut()
                },
            )
        }
        "deactivate" -> DeactivateAccountDialog(
            isProcessing = ui.isDeleting,
            errorMessage = error,
            onDismiss = { onFlow(null) },
            onConfirm = { reason, reasonOtherText, password ->
                vm.deactivateAccount(
                    password = password,
                    reason = reason,
                    reasonOtherText = reasonOtherText,
                    onDone = {
                        onFlow(null)
                        toast.show("Account deactivated. Log in anytime to restore.")
                        onSignOut()
                    },
                    onError = { error = it },
                )
            },
        )
        "delete" -> DeleteAccountDialog(
            isProcessing = ui.isDeleting,
            errorMessage = error,
            onDismiss = { onFlow(null) },
            onConfirm = { reason, reasonOtherText, password ->
                vm.scheduleAccountDeletion(
                    password = password,
                    reason = reason,
                    reasonOtherText = reasonOtherText,
                    onDone = { deletionScheduledAt ->
                        onFlow(null)
                        toast.show("Account scheduled for deletion on ${RelativeTime.absolute(deletionScheduledAt)}.")
                        onSignOut()
                    },
                    onError = { error = it },
                )
            },
        )
    }
}

/** The display name, held to Edit profile's rule: no check marks or badge symbols (item 6). */
@Composable
private fun NameDialog(initial: String, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var draft by remember { mutableStateOf(initial) }
    val rule = nameRuleError(draft)
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Display name") },
        text = {
            Column {
                LokipsTextField(draft, { draft = it }, placeholder = "Name", imeAction = ImeAction.Done)
                rule?.let { Text(it, color = LokipsTheme.colors.error, modifier = Modifier.padding(top = 8.dp)) }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(draft) }, enabled = draft.trim().isNotEmpty() && rule == null) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

/** A full-bleed modal that hosts an existing full-screen flow (phone verify, reset password). */
@Composable
private fun FullScreenDialog(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnClickOutside = false),
    ) {
        Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) { content() }
    }
}

/**
 * The lists that already work — blocked and muted accounts, muted words, interests —
 * inside the new Settings frame instead of the old tabbed screen. [kind] is
 * "blocked", "muted_words" or "interests". Their sections are the existing ones, so
 * what they store and where is unchanged.
 */
@Composable
internal fun ManagePage(kind: String, onBack: () -> Unit, vm: SettingsViewModel = hiltViewModel()) {
    val toast = LocalToastController.current
    val ui by vm.ui.collectAsStateWithLifecycle()
    val title = when (kind) {
        "blocked" -> "Blocked and muted"
        "muted_words" -> "Muted words"
        else -> "Interests"
    }
    Column(Modifier.fillMaxSize()) {
        SettingsTopBar(title, onBack)
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 32.dp),
        ) {
            // The stores are not observable; a local change bumps `revision` and this re-reads them.
            key(ui.revision) {
                GroupCard {
                    Column(Modifier.padding(16.dp)) {
                        when (kind) {
                            "blocked" -> {
                                AccountListSection(
                                    title = "Blocked Accounts",
                                    accounts = vm.accountBlockStore.blocked,
                                    actionLabel = "Unblock",
                                    emptyText = "No blocked accounts.",
                                    isMutedAction = false,
                                    onAction = { account ->
                                        vm.unblock(account)
                                        toast.show("Unblocked @${account.username}")
                                    },
                                )
                                AccountListSection(
                                    title = "Muted Accounts",
                                    accounts = vm.accountBlockStore.muted,
                                    actionLabel = "Unmute",
                                    emptyText = "No muted accounts.",
                                    isMutedAction = true,
                                    onAction = { account ->
                                        vm.unmute(account)
                                        toast.show("Unmuted @${account.username}")
                                    },
                                    modifier = Modifier.padding(top = 24.dp),
                                )
                            }
                            "muted_words" -> MutedWordsSection(
                                words = vm.mutedWords.words.toList(),
                                onAdd = { vm.addMutedWord(it) },
                                onRemove = { vm.removeMutedWord(it) },
                            )
                            else -> InterestsSection(
                                selected = ui.user?.interests.orEmpty().toSet(),
                                onToggle = { vm.toggleInterest(it) },
                            )
                        }
                    }
                }
            }
        }
    }
}
