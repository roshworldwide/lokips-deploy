package com.lokips.android.ui.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.AccountStatusDto
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.SettingsRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.store.SettingsStore
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.time.Instant
import javax.inject.Inject

/** Hands the two combined pages what they call: the repository, the store, and a way to refresh the account. */
@HiltViewModel
class SettingsHubViewModel @Inject constructor(
    val repo: SettingsRepository,
    val store: SettingsStore,
    private val session: SessionManager,
) : ViewModel() {
    suspend fun refreshMe() = session.refreshMe()
}

/**
 * Something loaded once and kept: [value] is null until the first answer, [failed]
 * says it did not come. A section holds one so it never refetches on a recompose.
 */
internal class Remote<T>(private val fetch: suspend () -> T) {
    var value by mutableStateOf<T?>(null)
        private set
    var failed by mutableStateOf(false)
        private set

    suspend fun refresh() {
        try {
            value = fetch()
            failed = false
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failed = true
        }
    }
}

@Composable
internal fun <T> rememberRemote(fetch: suspend () -> T): Remote<T> {
    val remote = remember { Remote(fetch) }
    LaunchedEffect(remote) { remote.refresh() }
    return remote
}

/**
 * Runs an action; when the server says it needs the password again (`reauth_required`)
 * it asks through [ask] and the action runs once more after "Confirm it's you".
 * Any other failure becomes the 3-second notice. The session is never ended by this:
 * a wrong password is a typo, not an expired login (`ApiError.ReauthRequired`).
 */
internal class Guard(
    private val scope: CoroutineScope,
    private val store: SettingsStore,
    private val ask: (suspend () -> Unit) -> Unit,
) {
    fun run(action: suspend () -> Unit) {
        scope.launch {
            try {
                action()
            } catch (e: CancellationException) {
                throw e
            } catch (e: ApiError.ReauthRequired) {
                ask(action)
            } catch (e: Throwable) {
                store.showNotice(e.userMessage("Something went wrong. Try again."))
            }
        }
    }
}

internal class HubEnv(
    val repo: SettingsRepository,
    val store: SettingsStore,
    val guard: Guard,
    val user: User?,
    val refreshMe: suspend () -> Unit,
    val openPremium: () -> Unit,
)

private class HubSection(val id: String, val title: String, val feature: String, val content: @Composable () -> Unit)

/**
 * Security and data / Plan and status (handoff item 1, A6.4–A6.18): the screens the
 * design gave a page each — Email, Two-step, Sessions, Download your data, Plan,
 * Verification, Account status, Your reports — as two scrolling pages of sections,
 * so everything about the account's security, or standing, is one screen away.
 * A row that used to open one of them opens its page scrolled to its section
 * ([anchor]). A section the server does not offer is left out.
 */
@Composable
internal fun HubPage(
    hub: String,
    anchor: String?,
    env: RowEnv,
    onBack: () -> Unit,
    onOpenPremium: () -> Unit,
    vm: SettingsHubViewModel = hiltViewModel(),
) {
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<(suspend () -> Unit)?>(null) }
    val guard = remember { Guard(scope, vm.store) { action -> pending = action } }
    val h = HubEnv(vm.repo, vm.store, guard, env.user, { vm.refreshMe() }, onOpenPremium)

    val all = if (hub == "security") {
        listOf(
            HubSection("change_email", "Email", "email_change") { EmailSection(h) },
            HubSection("two_step", "Two-step verification", "two_step") { TwoStepSection(h) },
            HubSection("sessions", "Where you're logged in", "sessions") { SessionsSection(h) },
            HubSection("identities", "Linked sign-ins", "identities") { IdentitiesSection(h) },
            HubSection("data_export", "Download your data", "data_export") { ExportSection(h) },
        )
    } else {
        listOf(
            HubSection("plan", "Plan and billing", "plan") { PlanSection(h) },
            HubSection("verification", "Verification", "verification") { VerificationSection(h) },
            HubSection("account_status", "Account status", "account_status") { AccountStatusSection(h) },
            HubSection("reports", "Your reports", "reports") { ReportsSection(h) },
        )
    }
    val sections = all.filter { env.rules.supports(it.feature) }

    val scroll = rememberScrollState()
    val tops = remember { mutableStateMapOf<String, Int>() }
    LaunchedEffect(anchor) {
        if (anchor != null) {
            val y = snapshotFlow { tops[anchor] }.filterNotNull().first()
            scroll.scrollTo(y)
        }
    }

    Column(Modifier.fillMaxSize()) {
        SettingsTopBar(if (hub == "security") "Security and data" else "Plan and status", onBack)
        OfflineBanner(env.store.offline)
        Column(Modifier.verticalScroll(scroll).padding(start = 16.dp, end = 16.dp, bottom = 32.dp)) {
            sections.forEach { s ->
                Column(Modifier.fillMaxWidth().onGloballyPositioned { tops[s.id] = it.positionInParent().y.toInt() }) {
                    SectionTitle(s.title)
                    Spacer(Modifier.height(12.dp))
                    s.content()
                }
            }
        }
    }

    pending?.let { action ->
        ReauthDialog(
            repo = vm.repo,
            onConfirmed = { pending = null; guard.run(action) },
            onDismiss = { pending = null },
        )
    }
}

// ── Small pieces ────────────────────────────────────────────────────────────

@Composable
internal fun HubCard(content: @Composable () -> Unit) {
    GroupCard { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { content() } }
}

@Composable
internal fun HubText(text: String, muted: Boolean = true, bold: Boolean = false) {
    val c = settingsColors
    Text(
        text,
        style = LokipsType.sans(if (muted) 14 else 16, if (bold) FontWeight.SemiBold else FontWeight.Normal),
        color = if (muted) c.textSecondary else c.textPrimary,
    )
}

/** A left label and a right value, like a read-only row. */
@Composable
internal fun HubLine(label: String, value: String) {
    val c = settingsColors
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), style = LokipsType.sans(16), color = c.textPrimary)
        Text(value, style = LokipsType.sans(15), color = c.textSecondary)
    }
}

@Composable
internal fun HubButton(text: String, enabled: Boolean = true, onClick: () -> Unit) {
    AccentCapsule(text, height = 40.dp, onClick = { if (enabled) onClick() }, modifier = Modifier.alpha(if (enabled) 1f else 0.4f))
}

/** A quiet text action: "Log out", "Turn off". [danger] paints it red. */
@Composable
internal fun HubLink(text: String, danger: Boolean = false, onClick: () -> Unit) {
    val c = settingsColors
    Text(
        text,
        modifier = Modifier.clickable(role = Role.Button, onClick = onClick).padding(vertical = 8.dp),
        style = LokipsType.sans(15, FontWeight.SemiBold),
        color = if (danger) c.danger else c.accentText,
    )
}

@Composable
internal fun Loading(remote: Remote<*>) {
    if (remote.value == null) HubText(if (remote.failed) "Couldn't load this. Try again." else "Loading…")
}

private fun isoMs(s: String?): Long? = runCatching { Instant.parse(s.orEmpty()).toEpochMilli() }.getOrNull()

internal fun isoDate(s: String?): String = isoMs(s)?.let { RelativeTime.absolute(it) }.orEmpty()

private fun ago(s: String?): String {
    val ms = isoMs(s) ?: return ""
    val t = RelativeTime.short(ms)
    return when {
        t == "now" -> "just now"
        t.length <= 3 -> "$t ago"
        else -> t
    }
}

internal fun openHttps(uri: androidx.compose.ui.platform.UriHandler, url: String) {
    if (url.startsWith("https://")) runCatching { uri.openUri(url) }
}

/** "Confirm it's you" (A6.3): the password, then a code when two-step is on. Never signs anyone out. */
@Composable
internal fun ReauthDialog(repo: SettingsRepository, onConfirmed: () -> Unit, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var needCode by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val ready = if (needCode) code.isNotBlank() else password.isNotEmpty()

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Confirm it's you") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (needCode) {
                    Text("Enter the 6-digit code from your authenticator app, or a backup code.")
                    LokipsTextField(code, { code = it }, placeholder = "Code", keyboardType = KeyboardType.Number)
                } else {
                    Text("Enter your password to continue.")
                    LokipsTextField(password, { password = it }, placeholder = "Password", isSecure = true)
                }
                error?.let { Text(it, color = settingsColors.danger) }
            }
        },
        confirmButton = {
            TextButton(
                enabled = ready && !busy,
                onClick = {
                    scope.launch {
                        busy = true
                        error = null
                        try {
                            val digits = code.trim()
                            val answer = when {
                                !needCode -> repo.reauth(password = password)
                                digits.length == 6 && digits.all { it.isDigit() } -> repo.reauth(totp = digits)
                                else -> repo.reauth(backupCode = digits)
                            }
                            if (answer.confirmed) onConfirmed() else if (answer.challenge == "two_step") needCode = true
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: ApiError.InvalidCredentials) {
                            error = if (needCode) "That code didn't work." else "Your password is incorrect."
                        } catch (e: Throwable) {
                            error = e.userMessage("Couldn't confirm. Try again.")
                        }
                        busy = false
                    }
                },
            ) { Text(if (needCode) "Confirm" else "Continue") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } },
    )
}

// ── Security and data ───────────────────────────────────────────────────────

/** A6.4: the address, and a new one by a code sent to it. */
@Composable
private fun EmailSection(h: HubEnv) {
    var stage by remember { mutableStateOf(0) }
    var email by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    HubCard {
        HubLine("Email", h.user?.email.orEmpty())
        when (stage) {
            0 -> HubLink("Change email") { stage = 1 }
            1 -> {
                LokipsTextField(email, { email = it }, placeholder = "New email", keyboardType = KeyboardType.Email)
                HubButton("Send code", enabled = email.contains("@") && !busy) {
                    busy = true
                    h.guard.run {
                        try {
                            h.repo.startEmailChange(email.trim())
                            stage = 2
                        } finally {
                            busy = false
                        }
                    }
                }
            }
            else -> {
                HubText("We sent a code to ${email.trim()}. It expires in 15 minutes.")
                LokipsTextField(code, { code = it }, placeholder = "Code", keyboardType = KeyboardType.Number)
                HubButton("Confirm", enabled = code.trim().length >= 4 && !busy) {
                    busy = true
                    h.guard.run {
                        try {
                            h.repo.confirmEmailChange(code.trim())
                            h.refreshMe()
                            stage = 0
                            code = ""
                            h.store.showNotice("Email updated.")
                        } finally {
                            busy = false
                        }
                    }
                }
            }
        }
    }
}

/**
 * A6.5 with an authenticator app. The server sends the secret, an `otpauth://` link and
 * (since 1 Nov) the QR code as `qrModules`, which [QrCode] draws. The key stays under it in
 * groups of four with a button that opens the user's authenticator app straight onto it, and
 * is all there is on a server that sends no modules.
 */
@Composable
private fun TwoStepSection(h: HubEnv) {
    val c = settingsColors
    val clipboard = LocalClipboardManager.current
    val uri = LocalUriHandler.current
    val state = rememberRemote { h.repo.twoStep() }
    var setup by remember { mutableStateOf<com.lokips.android.data.model.TwoStepSetupDto?>(null) }
    var codes by remember { mutableStateOf<List<String>?>(null) }
    var code by remember { mutableStateOf("") }
    var confirmOff by remember { mutableStateOf(false) }
    val on = state.value?.enabled == true

    HubCard {
        HubLine("Two-step verification", if (on) "On" else "Off")
        Loading(state)
        val shown = codes
        val pendingSetup = setup
        when {
            shown != null -> {
                HubText("Save these backup codes somewhere safe. Each one works once, if you lose your phone.")
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(c.page).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) { shown.forEach { Text(it, style = LokipsType.mono(15), color = c.textPrimary) } }
                Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    HubLink("Copy") { clipboard.setText(AnnotatedString(shown.joinToString("\n"))) }
                    HubLink("Done") { codes = null }
                }
            }
            pendingSetup != null -> {
                // The server draws the code as a grid of modules; an older one sends only the key.
                val qr = remember(pendingSetup) { QrGrid.parse(pendingSetup.qrModules) }
                if (qr != null) {
                    HubText("Scan this QR code with an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.")
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { QrCode(qr) }
                    HubText("Can't scan it? Enter this key:")
                } else {
                    HubText("Add this key to your authenticator app, then enter the 6-digit code it shows.")
                }
                Text(
                    pendingSetup.secret.chunked(4).joinToString(" "),
                    style = LokipsType.mono(16, FontWeight.Medium),
                    color = c.textPrimary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    HubLink("Copy key") { clipboard.setText(AnnotatedString(pendingSetup.secret)) }
                    HubLink("Open authenticator app") { runCatching { uri.openUri(pendingSetup.otpauthUrl) } }
                }
                if (qr != null) HubText("Enter the 6-digit code from the app.")
                LokipsTextField(code, { code = it.filter(Char::isDigit).take(6) }, placeholder = "6-digit code", keyboardType = KeyboardType.Number)
                HubButton("Turn on", enabled = code.length == 6) {
                    h.guard.run {
                        codes = h.repo.twoStepConfirm(code).backupCodes
                        setup = null
                        code = ""
                        state.refresh()
                        h.store.load()
                    }
                }
            }
            !on && state.value != null -> {
                HubText("Ask for a code from an authenticator app when someone logs in to your account.")
                HubButton("Set up") { h.guard.run { setup = h.repo.twoStepSetup() } }
            }
            on -> {
                val left = state.value?.backupCodesLeft ?: 0
                HubText("Backup codes left: $left")
                Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    HubLink("New backup codes") {
                        h.guard.run {
                            codes = h.repo.twoStepNewBackupCodes().backupCodes
                            state.refresh()
                        }
                    }
                    HubLink("Turn off", danger = true) { confirmOff = true }
                }
            }
        }
    }
    if (confirmOff) {
        AlertDialog(
            onDismissRequest = { confirmOff = false },
            title = { Text("Turn off two-step verification?") },
            text = { Text("Your password will be the only thing between your account and someone else.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmOff = false
                    h.guard.run {
                        h.repo.twoStepDisable()
                        state.refresh()
                        h.store.load()
                    }
                }) { Text("Turn off", color = c.danger) }
            },
            dismissButton = { TextButton(onClick = { confirmOff = false }) { Text("Cancel") } },
        )
    }
}

/** A6.7: where you are logged in, with Log out on every other device and one for all of them. */
@Composable
private fun SessionsSection(h: HubEnv) {
    val c = settingsColors
    val sessions = rememberRemote { h.repo.sessions() }
    val list = sessions.value
    HubCard {
        Loading(sessions)
        list?.forEachIndexed { i, s ->
            if (i > 0) RowDivider(0.dp)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(s.device.ifBlank { "Unknown device" }, style = LokipsType.sans(16), color = c.textPrimary)
                    val line = listOf(s.app, if (s.current) "This device" else "Active ${ago(s.lastActiveAt)}")
                        .filter { it.isNotBlank() }.joinToString(" · ")
                    Text(line, style = LokipsType.sans(14), color = c.textSecondary)
                }
                if (!s.current) {
                    Spacer(Modifier.width(12.dp))
                    HubLink("Log out", danger = true) {
                        h.guard.run {
                            h.repo.revokeSession(s.id)
                            sessions.refresh()
                            h.store.load()
                        }
                    }
                }
            }
        }
        if (list != null && list.any { !it.current }) {
            HubLink("Log out of all other devices", danger = true) {
                h.guard.run {
                    h.repo.revokeOtherSessions()
                    sessions.refresh()
                    h.store.load()
                }
            }
        }
    }
}

private fun providerName(provider: String): String = provider.replaceFirstChar { it.uppercase() }

/**
 * A6.8: the Google and Apple sign-ins linked to this account. Connecting and disconnecting both
 * ask for the password ([Guard]); the server refuses to remove the last way to log in.
 *
 * Google can be linked from here (Credential Manager, [GoogleIdSignIn]) once the build has a web
 * client id. **Apple cannot be linked from Android**, so it is listed only when it is already
 * linked, and then it can only be disconnected.
 */
@Composable
private fun IdentitiesSection(h: HubEnv) {
    val c = settingsColors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val identities = rememberRemote { h.repo.identities() }
    var unlinking by remember { mutableStateOf<String?>(null) }
    val list = identities.value
    val linked = list.orEmpty().associateBy { it.provider }
    val shown = listOf("google", "apple").filter { it in linked || (it == "google" && GoogleIdSignIn.available) }

    HubCard {
        Loading(identities)
        if (list != null && shown.isEmpty()) HubText("No sign-ins are linked to this account.")
        shown.forEachIndexed { i, provider ->
            if (i > 0) RowDivider(0.dp)
            val identity = linked[provider]
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(providerName(provider), style = LokipsType.sans(16), color = c.textPrimary)
                    Text(
                        if (identity != null) {
                            listOfNotNull("Connected", identity.email?.takeIf { it.isNotBlank() }).joinToString(" · ")
                        } else {
                            "Not connected"
                        },
                        style = LokipsType.sans(14),
                        color = c.textSecondary,
                    )
                }
                Spacer(Modifier.width(12.dp))
                if (identity != null) {
                    HubLink("Disconnect", danger = true) { unlinking = provider }
                } else {
                    HubLink("Connect") {
                        val activity = context.findActivity()
                        scope.launch {
                            if (activity == null) {
                                h.store.showNotice("Couldn't connect Google.")
                                return@launch
                            }
                            // The Google sheet opens once; if the password is asked for next, the token is reused.
                            when (val outcome = GoogleIdSignIn.idToken(activity)) {
                                is GoogleIdSignIn.Outcome.Ok -> h.guard.run {
                                    h.repo.linkGoogle(outcome.idToken)
                                    identities.refresh()
                                    h.store.load()
                                }
                                GoogleIdSignIn.Outcome.Cancelled -> Unit
                                GoogleIdSignIn.Outcome.NoAccount -> h.store.showNotice("There's no Google account on this phone.")
                                GoogleIdSignIn.Outcome.Failed -> h.store.showNotice("Couldn't connect Google.")
                            }
                        }
                    }
                }
            }
        }
    }

    unlinking?.let { provider ->
        AlertDialog(
            onDismissRequest = { unlinking = null },
            title = { Text("Disconnect ${providerName(provider)}?") },
            text = { Text("You won't be able to log in with it any more.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        unlinking = null
                        h.guard.run {
                            h.repo.unlinkIdentity(provider)
                            identities.refresh()
                            h.store.load()
                        }
                    },
                ) { Text("Disconnect", color = c.danger) }
            },
            dismissButton = { TextButton(onClick = { unlinking = null }) { Text("Cancel") } },
        )
    }
}

/** A6.15: request a ZIP of everything, then download it from a short-lived link once it is ready. */
@Composable
private fun ExportSection(h: HubEnv) {
    val uri = LocalUriHandler.current
    val export = rememberRemote { h.repo.latestExport() }
    val e = export.value
    HubCard {
        Loading(export)
        HubText("A ZIP with your profile, posts, drops, messages, uploads, follows, lists, settings, reports and login history.")
        if (e != null) {
            when (e.status) {
                "preparing" -> HubText(
                    "We're preparing your file. We'll email ${e.emailMasked ?: "you"} when it's ready, usually within 48 hours.",
                    muted = false,
                )
                "ready" -> {
                    HubText("Ready until ${isoDate(e.expiresAt)}", muted = false)
                    HubButton("Download") {
                        h.guard.run { openHttps(uri, h.repo.exportLink()) }
                    }
                }
                else -> HubButton("Request a download") {
                    h.guard.run {
                        h.repo.requestExport()
                        export.refresh()
                    }
                }
            }
        }
    }
}

// ── Plan and status ─────────────────────────────────────────────────────────

/** A6.14: the plan and when it renews, and where to manage it. Buying stays on the existing Premium screen. */
@Composable
private fun PlanSection(h: HubEnv) {
    val uri = LocalUriHandler.current
    val plan = rememberRemote { h.repo.subscription() }
    val p = plan.value
    HubCard {
        Loading(plan)
        if (p != null) {
            val name = when (p.plan) {
                "portfolio" -> "Portfolio"
                "bureaucrat" -> "Bureaucrat"
                else -> "Basic"
            }
            HubLine("Plan", name)
            val status = when {
                p.status == "active" && p.renewsAt != null -> "Renews on ${isoDate(p.renewsAt)}"
                p.status == "ending" && p.endsAt != null -> "Ends on ${isoDate(p.endsAt)}"
                p.plan == "free" -> "Basic (free)"
                else -> ""
            }
            if (status.isNotEmpty()) HubText(status)
            when (p.store) {
                "google" -> HubLink("Manage in Google Play") {
                    openHttps(uri, "https://play.google.com/store/account/subscriptions")
                }
                "web" -> p.manageUrl?.let { url -> HubLink("Manage subscription") { openHttps(uri, url) } }
                "apple" -> HubText("You subscribed on your iPhone. Manage it there.")
            }
            HubLink("Compare plans", onClick = h.openPremium)
        }
    }
}

/**
 * A6.14. Status from `GET /me/verification`, and the way in when there is one.
 *
 * **Apply only appears when the server sends an `applyUrl`.** The badge is not
 * open to applications yet, and a button that leads nowhere is worse than no
 * button — this is the same contract iOS's `VerificationScreen` uses, so the
 * day the backend starts sending that field both apps light up with no
 * release. Until then the card says so plainly rather than implying a form
 * exists somewhere the user has not found.
 */
@Composable
private fun VerificationSection(h: HubEnv) {
    val uri = LocalUriHandler.current
    val verification = rememberRemote { h.repo.verification() }
    val v = verification.value
    HubCard {
        Loading(verification)
        if (v != null) {
            when (v.state) {
                "verified" -> HubText(
                    "Your account is verified." + v.since?.let { " Since ${isoDate(it)}." }.orEmpty(),
                    muted = false,
                )
                "in_review" -> {
                    HubText("In review", muted = false)
                    HubText("We're looking at your account. You'll hear from us here.")
                }
                else -> {
                    HubText("Not verified", muted = false)
                    val apply = v.applyUrl
                    if (!apply.isNullOrBlank()) {
                        HubButton("Apply") { openHttps(uri, apply) }
                    } else {
                        HubText(
                            "Verification isn't open for applications yet. Keep your profile and " +
                                "professional details up to date — this is where it will appear.",
                        )
                    }
                }
            }
        }
    }
}

/** A6.18: your standing, in the server's own words, then warnings and removals with an Appeal while one is possible. */
@Composable
private fun AccountStatusSection(h: HubEnv) {
    val c = settingsColors
    val status = rememberRemote { h.repo.accountStatus() }
    val s = status.value
    var appealing by remember { mutableStateOf<String?>(null) }
    var text by remember { mutableStateOf("") }
    HubCard {
        Loading(status)
        if (s != null) {
            val standing = when (s.standing) {
                "limited" -> "Some features are limited"
                "at_risk" -> "Your account is at risk"
                else -> "Good standing"
            }
            Text(standing, style = LokipsType.sans(16, FontWeight.SemiBold), color = if (s.standing == "good") c.success else c.textPrimary)
            if (s.explanation.isNotBlank()) HubText(s.explanation)
            if (s.items.isEmpty()) HubText("No warnings or removed content.")
            s.items.forEach { item ->
                RowDivider(0.dp)
                Text(item.rule, style = LokipsType.sans(16), color = c.textPrimary)
                HubText(RelativeTime.absolute(item.createdAt) + item.detail?.let { " · $it" }.orEmpty())
                item.preview?.takeIf { it.isNotBlank() }?.let { HubText("\"$it\"") }
                AppealBlock(item, open = appealing == item.id, text = text, onText = { text = it.take(1000) },
                    onOpen = { appealing = item.id; text = "" }, onClose = { appealing = null },
                    onSend = {
                        h.guard.run {
                            h.repo.appeal(item.id, text.trim())
                            appealing = null
                            status.refresh()
                        }
                    })
            }
        }
    }
}

@Composable
private fun AppealBlock(
    item: AccountStatusDto.Item,
    open: Boolean,
    text: String,
    onText: (String) -> Unit,
    onOpen: () -> Unit,
    onClose: () -> Unit,
    onSend: () -> Unit,
) {
    val appeal = item.appeal ?: return
    when (appeal.state) {
        "available" -> if (open) {
            LokipsTextField(text, onText, placeholder = "Tell us why this was a mistake", singleLine = false)
            Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                HubButton("Send", enabled = text.isNotBlank(), onClick = onSend)
                HubLink("Cancel", onClick = onClose)
            }
        } else {
            HubLink("Appeal", onClick = onOpen)
        }
        "sent" -> HubText("Appeal sent. We'll review it within ${appeal.reviewDays} days.")
        "decided" -> appeal.outcome?.takeIf { it.isNotBlank() }?.let { HubText(it) }
    }
}

/** A6.17: what you reported in the last 90 days, with where each one stands. */
@Composable
private fun ReportsSection(h: HubEnv) {
    val c = settingsColors
    val reports = rememberRemote { h.repo.reports() }
    val list = reports.value
    HubCard {
        Loading(reports)
        if (list != null && list.isEmpty()) HubText("You haven't reported anything recently.")
        list?.forEachIndexed { i, r ->
            if (i > 0) RowDivider(0.dp)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(r.targetLabel, style = LokipsType.sans(16), color = c.textPrimary)
                    Text(
                        listOf(r.reason, isoDate(r.createdAt)).filter { it.isNotBlank() }.joinToString(" · "),
                        style = LokipsType.sans(14),
                        color = c.textSecondary,
                    )
                }
                Spacer(Modifier.width(12.dp))
                val (label, color) = when (r.status) {
                    "action_taken" -> "Action taken" to c.success
                    "no_violation" -> "No violation found" to c.textSecondary
                    else -> "In review" to c.accentText
                }
                Text(
                    label,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.14f)).padding(horizontal = 10.dp, vertical = 4.dp),
                    style = LokipsType.sans(12, FontWeight.SemiBold),
                    color = color,
                )
            }
        }
    }
}
