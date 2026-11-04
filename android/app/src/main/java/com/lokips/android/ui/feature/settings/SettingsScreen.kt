package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.BuildConfig
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.store.BlockedAccount
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.feature.auth.BrandLogo
import com.lokips.android.ui.feature.auth.ForgotPasswordScreen
import com.lokips.android.ui.feature.auth.ResetMode
import com.lokips.android.ui.feature.auth.PhoneVerifyScreen
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.core.common.LegalLinks
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Settings categories — port of iOS `SettingsView.Category` (label + SF-symbol → MD icon). */
private enum class SettingsCategory(val label: String, val icon: ImageVector) {
    ACCOUNT("Account", Icons.Outlined.Settings),
    PRIVACY("Privacy", Icons.Outlined.Shield),
    NOTIFICATIONS("Notifications", Icons.Outlined.Notifications),
    CONTENT("Content", Icons.Outlined.RemoveRedEye),
    BLOCKED("Blocked", Icons.Filled.Group),
    ABOUT("About", Icons.Outlined.Public),
}

private const val ABOUT_URL = LegalLinks.ABOUT

/**
 * Settings & Privacy — a native rendering of iOS `SettingsView`: a horizontal
 * category bar (Account · Privacy · Notifications · Content · Blocked · About)
 * with the selected category's body below. Top bar shows the title and a back
 * arrow. Nav (sign-out / change-password routing) is wired by the parent.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onSignOut: () -> Unit,
    onChangePassword: () -> Unit = {},
    onOpenHelpCentre: () -> Unit = {},
    onOpenContactSupport: () -> Unit = {},
    /** Deep link: "blocked" opens straight on the Blocked accounts section. */
    initialSection: String? = null,
    vm: SettingsViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val uriHandler = LocalUriHandler.current
    val ui by vm.ui.collectAsStateWithLifecycle()
    val user = ui.user

    var category by remember {
        mutableStateOf(
            SettingsCategory.entries.firstOrNull { it.name.equals(initialSection, ignoreCase = true) }
                ?: SettingsCategory.ACCOUNT,
        )
    }

    // Account-tab inline state.
    var editingName by remember { mutableStateOf(false) }
    var nameDraft by remember { mutableStateOf("") }
    var showPhoneVerify by remember { mutableStateOf(false) }
    var showChangePassword by remember { mutableStateOf(false) }
    var changePasswordError by remember { mutableStateOf<String?>(null) }
    /** The OTP reset — for a password the user can no longer supply. */
    var showForgotPassword by remember { mutableStateOf(false) }
    var showDeactivateDialog by remember { mutableStateOf(false) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var lifecycleError by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = {
                Text(
                    "Settings & Privacy",
                    style = LokipsType.sans(17, FontWeight.SemiBold),
                    color = colors.ink,
                    maxLines = 1,
                )
            },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )

        CategoryBar(selected = category, onSelect = { category = it })
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
        ) {
            when (category) {
                SettingsCategory.ACCOUNT -> SettingsAccountContent(
                    username = user?.username ?: "",
                    name = user?.name ?: "",
                    email = user?.email ?: "Not set",
                    phone = user?.phone ?: "Not set",
                    phoneVerified = user?.phoneVerified == true,
                    isProcessing = ui.isDeleting,
                    editingName = editingName,
                    nameDraft = nameDraft,
                    onNameDraftChange = { nameDraft = it },
                    onStartEditName = { nameDraft = user?.name ?: ""; editingName = true },
                    onCancelEditName = { editingName = false },
                    onSaveName = { vm.saveName(nameDraft); editingName = false },
                    onVerifyPhone = { showPhoneVerify = true },
                    onChangePassword = { onChangePassword(); showChangePassword = true },
                    onDeactivateAccount = { lifecycleError = null; showDeactivateDialog = true },
                    onDeleteAccount = { lifecycleError = null; showDeleteDialog = true },
                )

                SettingsCategory.PRIVACY -> PrivacyTab(
                    isPrivate = user?.isPrivate == true,
                    whoCanMessage = user?.whoCanMessage ?: "everyone",
                    onSetPrivate = vm::setPrivate,
                    onSetWhoCanMessage = vm::setWhoCanMessage,
                    store = vm.localSettings,
                )

                SettingsCategory.NOTIFICATIONS -> NotificationsTab(store = vm.localSettings)

                // `key(ui.revision)` re-reads the non-observable local stores
                // (muted words / blocked / muted) whenever a local mutation bumps the
                // revision, so the lists below stay fresh.
                SettingsCategory.CONTENT -> key(ui.revision) {
                    ContentTab(
                        interests = user?.interests.orEmpty().toSet(),
                        onToggleInterest = vm::toggleInterest,
                        mutedWords = vm.mutedWords.words.toList(),
                        onAddMutedWord = vm::addMutedWord,
                        onRemoveMutedWord = vm::removeMutedWord,
                        store = vm.localSettings,
                    )
                }

                SettingsCategory.BLOCKED -> key(ui.revision) {
                    BlockedTab(
                        blocked = vm.accountBlockStore.blocked,
                        muted = vm.accountBlockStore.muted,
                        onUnblock = { account ->
                            vm.unblock(account)
                            toast.show("Unblocked @${account.username}")
                        },
                        onUnmute = { account ->
                            vm.unmute(account)
                            toast.show("Unmuted @${account.username}")
                        },
                    )
                }

                SettingsCategory.ABOUT -> AboutTab(
                    username = user?.username ?: "",
                    onOpenLink = { url -> uriHandler.openUri(url) },
                    onOpenHelpCentre = onOpenHelpCentre,
                    onOpenContactSupport = onOpenContactSupport,
                    onSignOut = onSignOut,
                )
            }
        }
    }

    // MARK: - Phone verify (reuses the existing full-screen flow as a sheet/dialog).
    if (showPhoneVerify) {
        FullScreenSheet(onDismiss = { showPhoneVerify = false }) {
            PhoneVerifyScreen(onDone = { showPhoneVerify = false })
        }
    }

    // MARK: - Change password (reuses ForgotPasswordScreen → same reset endpoint).
    // iOS presents ForgotPasswordView as a sheet here; we mirror that inline. The
    // parent's `onChangePassword` already fired on tap (for analytics / its own
    // routing) but the inline sheet is the default, so password change works even
    // when the parent passes the default no-op.
    //
    // Finishing it does NOT just dismiss the sheet. `/auth/password-reset/confirm-code`
    // revokes every session for the account, so by the time the flow reports
    // success this device's token is already dead — dropping the user back into
    // Settings left them holding it, with every subsequent request 401-ing until
    // some unrelated call happened to trip the global sign-out. The flow ends
    // where its own confirmation says it does: signed out, on Login.
    if (showChangePassword) {
        ChangePasswordDialog(
            isProcessing = ui.isChangingPassword,
            errorMessage = changePasswordError,
            onDismiss = {
                showChangePassword = false
                changePasswordError = null
            },
            onForgotPassword = {
                showChangePassword = false
                changePasswordError = null
                showForgotPassword = true
            },
            onConfirm = { current, next ->
                changePasswordError = null
                vm.changePassword(
                    currentPassword = current,
                    newPassword = next,
                    onDone = {
                        showChangePassword = false
                        toast.show("Password changed.")
                    },
                    onError = { changePasswordError = it },
                )
            },
        )
    }

    // Someone who has FORGOTTEN their password can't supply the current one, so
    // the OTP reset stays reachable from here. It revokes every session, which
    // is why finishing it ends on Login rather than back in Settings.
    if (showForgotPassword) {
        FullScreenSheet(onDismiss = { showForgotPassword = false }) {
            ForgotPasswordScreen(
                mode = ResetMode.CHANGE,
                prefillIdentifier = user?.email,
                onClose = { showForgotPassword = false },
                onCompleted = {
                    showForgotPassword = false
                    toast.show("Password changed. Please sign in again.")
                    onSignOut()
                },
            )
        }
    }

    // MARK: - Deactivate → deactivateAccount() → onSignOut().
    if (showDeactivateDialog) {
        DeactivateAccountDialog(
            isProcessing = ui.isDeleting,
            errorMessage = lifecycleError,
            onDismiss = { showDeactivateDialog = false; lifecycleError = null },
            onConfirm = { reason, reasonOtherText, password ->
                vm.deactivateAccount(
                    password = password,
                    reason = reason,
                    reasonOtherText = reasonOtherText,
                    onDone = {
                        showDeactivateDialog = false
                        toast.show("Account deactivated. Log in anytime to restore.")
                        onSignOut()
                    },
                    onError = { message -> lifecycleError = message },
                )
            },
        )
    }

    // MARK: - Delete (31-day grace) → scheduleAccountDeletion() → onSignOut().
    if (showDeleteDialog) {
        DeleteAccountDialog(
            isProcessing = ui.isDeleting,
            errorMessage = lifecycleError,
            onDismiss = { showDeleteDialog = false; lifecycleError = null },
            onConfirm = { reason, reasonOtherText, password ->
                vm.scheduleAccountDeletion(
                    password = password,
                    reason = reason,
                    reasonOtherText = reasonOtherText,
                    onDone = { deletionScheduledAt ->
                        showDeleteDialog = false
                        toast.show("Account scheduled for deletion on ${RelativeTime.absolute(deletionScheduledAt)}.")
                        onSignOut()
                    },
                    onError = { message -> lifecycleError = message },
                )
            },
        )
    }
}

// MARK: - Account content (STATELESS — the screenshot-test entry point)

/**
 * Account tab body, rendered from pure parameters so it can be captured headlessly
 * by Roborazzi. Reads only [LokipsTheme]; all data + interactions are passed in.
 *
 * Shows: username (read-only), display-name row with inline edit, email
 * (read-only), phone + Verify, password + Change, and the Danger Zone's
 * "Deactivate Account" / "Delete Account" pills (with a spinner while
 * [isProcessing]).
 */
@Composable
internal fun SettingsAccountContent(
    username: String,
    name: String,
    email: String,
    phone: String,
    phoneVerified: Boolean,
    isProcessing: Boolean,
    editingName: Boolean,
    nameDraft: String,
    onNameDraftChange: (String) -> Unit,
    onStartEditName: () -> Unit,
    onCancelEditName: () -> Unit,
    onSaveName: () -> Unit,
    onVerifyPhone: () -> Unit,
    onChangePassword: () -> Unit,
    onDeactivateAccount: () -> Unit,
    onDeleteAccount: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    Column(modifier = modifier.fillMaxWidth()) {
        SettingsHeading("Account", "Manage your account information and login details.")

        InfoRow(label = "Username", value = "@$username", note = "Username cannot be changed")

        // Display Name (inline edit)
        SettingsDivider()
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Display Name", style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink)
                if (editingName) {
                    NameEditField(draft = nameDraft, onDraftChange = onNameDraftChange)
                } else {
                    Text(name, style = LokipsType.sans(14), color = colors.muted)
                }
            }
            Spacer(Modifier.size(8.dp))
            if (editingName) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SettingsPillButton("Cancel", onClick = onCancelEditName, muted = true)
                    SettingsPillButton("Save", onClick = onSaveName)
                }
            } else {
                SettingsPillButton("Edit", onClick = onStartEditName)
            }
        }

        InfoRow(label = "Email", value = email, note = "Email cannot be changed once linked")

        // Phone
        SettingsDivider()
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Phone", style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(phone, style = LokipsType.sans(14), color = colors.muted)
                    if (phoneVerified) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                            Icon(Icons.Outlined.Verified, null, tint = colors.blue, modifier = Modifier.size(13.dp))
                            Text("Verified", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.blue)
                        }
                    }
                }
                if (!phoneVerified) {
                    Text("Verify your phone to secure your account", style = LokipsType.sans(12), color = colors.muted)
                }
            }
            Spacer(Modifier.size(8.dp))
            if (!phoneVerified) {
                SettingsFilledPill("Verify", onClick = onVerifyPhone)
            }
        }

        // Password
        SettingsDivider()
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Password", style = LokipsType.sans(15, FontWeight.Medium), color = colors.ink)
                Text("••••••••", style = LokipsType.sans(14), color = colors.muted)
            }
            SettingsPillButton("Change", onClick = onChangePassword)
        }
        SettingsDivider()

        // Danger Zone
        Text(
            "DANGER ZONE",
            style = LokipsType.sans(12, FontWeight.Bold),
            color = colors.error,
            modifier = Modifier.padding(top = 28.dp, bottom = 12.dp),
        )

        Column(
            modifier = Modifier
                .clip(LokipsShapes.card)
                .androidBorder(colors.error.copy(alpha = 0.2f))
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            DangerZoneAction(
                label = "Deactivate Account",
                description = "Temporarily hide your account. Reactivate anytime.",
                color = colors.ink,
                enabled = !isProcessing,
                onClick = onDeactivateAccount,
            )
            DangerZoneAction(
                label = "Delete Account",
                description = "Permanently delete after a 31-day grace period.",
                color = colors.error,
                enabled = !isProcessing,
                onClick = onDeleteAccount,
            )
        }
    }
}

/** A single Danger Zone row (label + subtext), outlined pill — port of the PDF's two danger buttons. */
@Composable
private fun DangerZoneAction(
    label: String,
    description: String,
    color: Color,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(LokipsShapes.input)
            .androidBorder(color.copy(alpha = 0.4f))
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Text(label, style = LokipsType.sans(14, FontWeight.SemiBold), color = color)
        Text(description, style = LokipsType.sans(11), color = color.copy(alpha = 0.7f))
    }
}

// MARK: - Privacy tab

@Composable
private fun PrivacyTab(
    isPrivate: Boolean,
    whoCanMessage: String,
    onSetPrivate: (Boolean) -> Unit,
    onSetWhoCanMessage: (String) -> Unit,
    store: LocalSettingsStore,
) {
    var discoverability by remember { mutableStateOf(store.discoverability) }
    var showLocation by remember { mutableStateOf(store.showLocation) }

    Column {
        SettingsHeading("Privacy & Safety")
        ToggleRow(
            "Private account",
            "Only approved followers can see your posts and lists. New follows become requests.",
            checked = isPrivate,
            onCheckedChange = onSetPrivate,
        )
        // A private account already restricts DMs to approved followers, so the
        // choice would be meaningless — hide it rather than show a dead control.
        if (!isPrivate) {
            SelectRow(
                "Who can message you",
                selection = whoCanMessage,
                options = listOf(
                    "everyone" to "Everyone",
                    "following" to "People you follow",
                    "followers" to "Followers",
                ),
                onSelect = onSetWhoCanMessage,
            )
        }
        ToggleRow(
            "Discoverability",
            "Let others find you by email or phone",
            checked = discoverability,
            onCheckedChange = { discoverability = it; store.discoverability = it },
        )
        ToggleRow(
            "Show location in posts",
            "Add location information to your posts",
            checked = showLocation,
            onCheckedChange = { showLocation = it; store.showLocation = it },
        )
    }
}

// MARK: - Notifications tab

@Composable
private fun NotificationsTab(store: LocalSettingsStore) {
    var push by remember { mutableStateOf(store.pushNotifications) }
    var email by remember { mutableStateOf(store.emailNotifications) }
    var likes by remember { mutableStateOf(store.notifyLikes) }
    var comments by remember { mutableStateOf(store.notifyComments) }
    var followers by remember { mutableStateOf(store.notifyFollowers) }
    var mentions by remember { mutableStateOf(store.notifyMentions) }
    var messages by remember { mutableStateOf(store.notifyMessages) }

    Column {
        SettingsHeading("Notification Preferences")
        ToggleRow("Push notifications", "Receive push notifications on this device", checked = push) { push = it; store.pushNotifications = it }
        ToggleRow("Email notifications", "Receive email updates about your activity", checked = email) { email = it; store.emailNotifications = it }
        ToggleRow("Likes", "Notify when someone likes your post", checked = likes) { likes = it; store.notifyLikes = it }
        ToggleRow("Replies", "Notify when someone replies to your post", checked = comments) { comments = it; store.notifyComments = it }
        ToggleRow("New followers", "Notify when someone follows you", checked = followers) { followers = it; store.notifyFollowers = it }
        ToggleRow("Mentions", "Notify when someone mentions you", checked = mentions) { mentions = it; store.notifyMentions = it }
        ToggleRow("Direct messages", "Notify when you receive a message", checked = messages) { messages = it; store.notifyMessages = it }
    }
}

// MARK: - Content tab

@Composable
private fun ContentTab(
    interests: Set<String>,
    onToggleInterest: (String) -> Unit,
    mutedWords: List<String>,
    onAddMutedWord: (String) -> Unit,
    onRemoveMutedWord: (String) -> Unit,
    store: LocalSettingsStore,
) {
    var showSensitive by remember { mutableStateOf(store.showSensitive) }

    Column {
        SettingsHeading("Content Preferences")
        InterestsSection(selected = interests, onToggle = onToggleInterest)
        ToggleRow(
            "Sensitive content",
            "Show posts that may contain sensitive content",
            checked = showSensitive,
            onCheckedChange = { showSensitive = it; store.showSensitive = it },
        )
        // Web Settings exposes no theme control (theme is applied silently); the
        // Android app follows the system theme, so no selector is shown here.
        MutedWordsSection(words = mutedWords, onAdd = onAddMutedWord, onRemove = onRemoveMutedWord)
    }
}

// MARK: - Blocked tab

@Composable
private fun BlockedTab(
    blocked: List<BlockedAccount>,
    muted: List<BlockedAccount>,
    onUnblock: (BlockedAccount) -> Unit,
    onUnmute: (BlockedAccount) -> Unit,
) {
    Column {
        SettingsHeading("Blocked & Muted")
        AccountListSection(
            title = "Blocked Accounts",
            accounts = blocked,
            actionLabel = "Unblock",
            emptyText = "No blocked accounts.",
            isMutedAction = false,
            onAction = onUnblock,
        )
        AccountListSection(
            title = "Muted Accounts",
            accounts = muted,
            actionLabel = "Unmute",
            emptyText = "No muted accounts.",
            isMutedAction = true,
            onAction = onUnmute,
            modifier = Modifier.padding(top = 24.dp),
        )
    }
}

// MARK: - About tab

@Composable
private fun AboutTab(
    username: String,
    /** Opens the given URL — each legal document has its own page. */
    onOpenLink: (String) -> Unit,
    onOpenHelpCentre: () -> Unit,
    onOpenContactSupport: () -> Unit,
    onSignOut: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column {
        SettingsHeading("About")

        Column(
            modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            BrandLogo(size = 64.dp)
            Text("Lokips", style = LokipsType.sans(28, FontWeight.Bold), color = colors.ink)
            // Read the build, don't retype it: this row said "1.0.0 (Beta)"
            // while the app shipped 2.0.31.
            Text(
                "Version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                style = LokipsType.sans(14),
                color = colors.muted,
            )
        }
        SettingsDivider()

        AboutLink("Terms of Service") { onOpenLink(LegalLinks.TERMS) }
        AboutLink("Privacy Policy") { onOpenLink(LegalLinks.PRIVACY) }
        AboutLink("Community Guidelines") { onOpenLink(LegalLinks.GUIDELINES) }
        AboutLink("Help Centre", onOpenHelpCentre)
        AboutLink("Contact Support", onOpenContactSupport)

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 28.dp)
                .clip(LokipsShapes.pill)
                .androidBorder(colors.error)
                .clickable { onSignOut() }
                .padding(vertical = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text("Log out @$username", style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.error)
        }
    }
}

// MARK: - Category bar

@Composable
private fun CategoryBar(selected: SettingsCategory, onSelect: (SettingsCategory) -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        SettingsCategory.entries.forEach { c ->
            val sel = c == selected
            Row(
                modifier = Modifier
                    .clip(LokipsShapes.input)
                    .background(if (sel) colors.blue.copy(alpha = 0.1f) else Color.Transparent)
                    .clickable { onSelect(c) }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(c.icon, null, tint = if (sel) colors.blue else colors.ink, modifier = Modifier.size(15.dp))
                Text(
                    c.label,
                    style = LokipsType.sans(15, if (sel) FontWeight.SemiBold else FontWeight.Normal),
                    color = if (sel) colors.blue else colors.ink,
                )
            }
        }
    }
}

// MARK: - Helpers

/** Capsule outline in the given color — small wrapper so the call sites read cleanly. */
private fun Modifier.androidBorder(color: Color): Modifier =
    this.border(1.dp, color, LokipsShapes.pill)

/**
 * A full-bleed modal that hosts an existing full-screen flow (phone verify /
 * change password) — the Android parallel of iOS `.sheet { ... }`.
 */
@Composable
private fun FullScreenSheet(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnClickOutside = false),
    ) {
        Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
            content()
        }
    }
}
