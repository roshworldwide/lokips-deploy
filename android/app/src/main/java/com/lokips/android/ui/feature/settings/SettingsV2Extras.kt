package com.lokips.android.ui.feature.settings

import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import coil3.compose.AsyncImage
import com.lokips.android.R
import com.lokips.android.data.model.PasskeyDto
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.store.DeviceStorage
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/*
 * The screens Settings had hidden for want of a page (handoff item 1, A6.6, A6.13,
 * A6.16, A6.20, A6.21): Storage, Licences, Grievance Officer, View profile as and
 * Passkeys. Each is a page on the settings stack ("screen:storage" …), built from
 * the same pieces as the two combined hubs (`HubCard`, `HubLine`, `HubLink`).
 */

/** A scrolling page under a nav bar, the frame every screen below shares. */
@Composable
private fun ExtraFrame(
    title: String,
    onBack: () -> Unit,
    offline: Boolean = false,
    content: @Composable () -> Unit,
) {
    Column(Modifier.fillMaxSize()) {
        SettingsTopBar(title, onBack)
        OfflineBanner(offline)
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) { content() }
    }
}

/** A small label over its value, for details that can run long (an address). */
@Composable
private fun DetailLine(label: String, value: String, onClick: (() -> Unit)? = null) {
    val c = settingsColors
    Column(
        Modifier.fillMaxWidth().let { if (onClick != null) it.clickable(role = Role.Button, onClick = onClick) else it },
    ) {
        Text(label, style = LokipsType.sans(14), color = c.textSecondary)
        Text(
            value,
            style = LokipsType.sans(16),
            color = if (onClick != null) c.accentText else c.textPrimary,
            modifier = Modifier.padding(top = 2.dp),
        )
    }
}

// ── Storage (A6.13) ─────────────────────────────────────────────────────────

@Composable
internal fun StoragePage(onBack: () -> Unit, vm: SettingsHubViewModel = hiltViewModel()) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var sizes by remember { mutableStateOf<DeviceStorage.Sizes?>(null) }
    var confirm by remember { mutableStateOf(false) }

    suspend fun measure() {
        sizes = withContext(Dispatchers.IO) { DeviceStorage.sizes(context) }
    }
    LaunchedEffect(Unit) { measure() }

    ExtraFrame("Storage", onBack) {
        val s = sizes
        HubText(
            if (s == null) "Measuring…" else "Lokips is using ${DeviceStorage.format(s.total)} on this device.",
            muted = false,
        )
        if (s != null) {
            HubCard {
                HubLine("Images and videos", DeviceStorage.format(s.images))
                HubLine("Voice notes and files", DeviceStorage.format(s.files))
                HubLine("Other", DeviceStorage.format(s.other))
            }
        }
        HubCard { HubLink("Clear cache") { confirm = true } }
    }

    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Clear cache?") },
            text = {
                Text(
                    "Downloaded images, videos, voice notes and files will be removed from this device. " +
                        "They'll download again when you open them.",
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirm = false
                        scope.launch {
                            withContext(Dispatchers.IO) { DeviceStorage.clear(context) }
                            measure()
                            vm.store.storageChanged()
                            vm.store.showNotice("Cache cleared.")
                        }
                    },
                ) { Text("Clear cache") }
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } },
        )
    }
}

// ── Open-source licences (A6.21) ────────────────────────────────────────────

/** [raw] is the full text bundled in `res/raw`; without one the entry points at the licence's own page. */
private class Licence(val name: String, val licence: String, val raw: Int? = null, val url: String? = null)

/**
 * Hand-kept, from `gradle/libs.versions.toml` — the Android half of the handoff's B7.4
 * `licences-native.json`. Add a line here in the change that adds a dependency.
 */
private val LICENCES = listOf(
    Licence("AndroidX and Jetpack Compose", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("Dagger and Hilt", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("Kotlin and kotlinx (serialization, coroutines, datetime)", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("Retrofit and OkHttp", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("Coil", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("Media3 (ExoPlayer)", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("CameraX", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence("Firebase Cloud Messaging", "Apache License 2.0", raw = R.raw.licence_apache_2_0),
    Licence(
        "Google Play services and Play app update",
        "Android Software Development Kit License",
        url = "https://developer.android.com/studio/terms",
    ),
    Licence("Razorpay Checkout", "Razorpay terms of use", url = "https://razorpay.com/terms/"),
    Licence(
        "Java library desugaring",
        "GNU GPL version 2 with the Classpath Exception",
        url = "https://github.com/google/desugar_jdk_libs/blob/master/LICENSE",
    ),
)

@Composable
internal fun LicencesPage(onBack: () -> Unit) {
    val c = settingsColors
    val context = LocalContext.current
    val uri = LocalUriHandler.current
    var open by rememberSaveable { mutableStateOf<Int?>(null) }
    BackHandler(enabled = open != null) { open = null }

    val entry = open?.let { LICENCES.getOrNull(it) }
    ExtraFrame(entry?.name ?: "Open-source licences", onBack = { if (open != null) open = null else onBack() }) {
        if (entry == null) {
            GroupCard {
                LICENCES.forEachIndexed { i, l ->
                    if (i > 0) RowDivider(16.dp)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .pressable { open = i }
                            .heightIn(min = 52.dp)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(l.name, style = LokipsType.sans(16), color = c.textPrimary)
                            Text(l.licence, style = LokipsType.sans(14), color = c.textSecondary)
                        }
                        Icon(
                            Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            null,
                            tint = c.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        } else {
            HubText(entry.licence, muted = false, bold = true)
            val text = remember(entry) {
                entry.raw?.let { id -> runCatching { context.resources.openRawResource(id).bufferedReader().use { it.readText() } }.getOrNull() }
            }
            if (text != null) {
                Text(text, style = LokipsType.mono(12), color = c.textPrimary)
            } else if (entry.url != null) {
                HubLink("Read the licence") { openHttps(uri, entry.url) }
            }
        }
    }
}

// ── Grievance Officer (A6.20) ───────────────────────────────────────────────

@Composable
internal fun GrievancePage(onBack: () -> Unit, vm: SettingsHubViewModel = hiltViewModel()) {
    val uri = LocalUriHandler.current
    val officer = rememberRemote { vm.repo.grievanceOfficer() }
    val o = officer.value
    ExtraFrame("Grievance Officer", onBack) {
        HubCard {
            Loading(officer)
            if (o != null) {
                if (o.name.isNotBlank()) DetailLine("Name", o.name)
                if (o.designation.isNotBlank()) DetailLine("Designation", o.designation)
                // Only a plain address becomes a mailto: link (C11); anything else is shown as text.
                val mail = o.email.trim()
                if (mail.isNotEmpty()) {
                    val safe = mail.contains('@') && mail.none { it.isWhitespace() || it == '?' || it == '&' }
                    DetailLine("Email", mail, onClick = if (safe) ({ runCatching { uri.openUri("mailto:$mail") } }) else null)
                }
                o.address?.takeIf { it.isNotBlank() }?.let { DetailLine("Address", it) }
                HubText(
                    "We acknowledge complaints within ${o.acknowledgeHours} hours and resolve them within ${o.resolveDays} days.",
                    muted = false,
                )
            }
        }
        HubText("You can also contact us through Report a problem or Contact support.")
    }
}

// ── View profile as (A6.16) ─────────────────────────────────────────────────

/**
 * Pick "The public" or "A follower", then see the profile the server builds for that
 * viewer (`GET /users/me/profile?viewAs=`, built by the code that serves real
 * viewers, so the preview cannot drift). It is a read-only header card: only the
 * profile route takes `viewAs`, so posts, drops and lists are not previewed.
 */
@Composable
internal fun ViewAsPage(onBack: () -> Unit, vm: SettingsHubViewModel = hiltViewModel()) {
    val c = settingsColors
    var viewing by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = viewing != null) { viewing = null }
    val mode = viewing

    ExtraFrame("View profile as", onBack = { if (viewing != null) viewing = null else onBack() }) {
        if (mode == null) {
            GroupCard {
                listOf("public" to "The public", "follower" to "A follower").forEachIndexed { i, (value, label) ->
                    if (i > 0) RowDivider(16.dp)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .pressable { viewing = value }
                            .heightIn(min = 52.dp)
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(label, modifier = Modifier.weight(1f), style = LokipsType.sans(16), color = c.textPrimary)
                        Icon(
                            Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            null,
                            tint = c.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        } else {
            key(mode) {
                Row(
                    Modifier.fillMaxWidth().clip(GROUP_SHAPE).background(c.accentWash).padding(start = 16.dp, end = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        if (mode == "public") "Viewing as the public" else "Viewing as a follower",
                        modifier = Modifier.weight(1f),
                        style = LokipsType.sans(15, FontWeight.SemiBold),
                        color = c.accentText,
                    )
                    TextButton(onClick = onBack) { Text("Done", color = c.accentText) }
                }
                val profile = rememberRemote { vm.repo.profileAs(mode) }
                Loading(profile)
                profile.value?.let { ProfilePreview(it) }
            }
        }
    }
}

/** Not clickable anywhere: this is a picture of the profile, not the profile. */
@Composable
private fun ProfilePreview(user: User) {
    val c = settingsColors
    val ring = user.dropRing != com.lokips.android.data.model.DropRingState.NONE
    GroupCard {
        val banner = user.banner
        if (!banner.isNullOrBlank() && !user.isLocked) {
            AsyncImage(
                model = banner,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().height(110.dp),
            )
        }
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier.let { if (ring) it.border(3.dp, c.accent, CircleShape).padding(5.dp) else it },
            ) { UserAvatar(name = user.name, imageUrl = user.avatar, size = 72.dp) }
            NameWithBadges(
                text = user.name,
                isVerified = user.isVerified,
                tier = user.subscriptionTier.takeIf { !user.isLocked } ?: SubscriptionTier.FREE,
                style = LokipsType.sans(20, FontWeight.Bold),
                color = c.textPrimary,
            )
            Text("@${user.username}", style = LokipsType.sans(15), color = c.textSecondary)
            if (user.isLocked) {
                HubText("This account is private.")
            } else {
                if (user.bio.isNotBlank()) Text(user.bio, style = LokipsType.sans(15), color = c.textPrimary)
                Text(
                    "${user.followers} followers · ${user.following} following" +
                        (user.postsCount?.let { " · $it posts" } ?: ""),
                    style = LokipsType.sans(14),
                    color = c.textSecondary,
                )
            }
        }
    }
}

// ── Passkeys (A6.6) ─────────────────────────────────────────────────────────

@Composable
internal fun PasskeysPage(onBack: () -> Unit, vm: SettingsHubViewModel = hiltViewModel()) {
    val c = settingsColors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<(suspend () -> Unit)?>(null) }
    val guard = remember { Guard(scope, vm.store) { action -> pending = action } }
    val passkeys = rememberRemote { vm.repo.passkeys() }
    var removing by remember { mutableStateOf<PasskeyDto?>(null) }
    val list = passkeys.value

    ExtraFrame("Passkeys", onBack, offline = vm.store.offline) {
        HubCard {
            Loading(passkeys)
            if (list != null && list.isEmpty()) {
                HubText("Log in with your screen lock instead of a password.")
            }
            list?.forEachIndexed { i, p ->
                if (i > 0) RowDivider(0.dp)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(p.name?.takeIf { it.isNotBlank() } ?: "Passkey", style = LokipsType.sans(16), color = c.textPrimary)
                        val dates = listOfNotNull(
                            p.createdAt?.let { "Added ${isoDate(it)}" },
                            p.lastUsedAt?.let { "Last used ${isoDate(it)}" },
                        ).joinToString(" · ")
                        if (dates.isNotEmpty()) Text(dates, style = LokipsType.sans(14), color = c.textSecondary)
                    }
                    Spacer(Modifier.width(12.dp))
                    HubLink("Remove", danger = true) { removing = p }
                }
            }
            HubButton("Add a passkey", enabled = !vm.store.offline) {
                val activity = context.findActivity()
                guard.run {
                    if (activity == null) {
                        vm.store.showNotice("Couldn't add a passkey.")
                    } else {
                        // Confirm it's you comes from the options call (the server asks for the password first).
                        val options = vm.repo.passkeyOptions()
                        when (val outcome = Passkeys.create(activity, options)) {
                            is Passkeys.Outcome.Ok -> {
                                vm.repo.addPasskey(outcome.json)
                                passkeys.refresh()
                                vm.store.load()
                            }
                            Passkeys.Outcome.Cancelled -> Unit
                            Passkeys.Outcome.Failed, Passkeys.Outcome.NoCredential ->
                                vm.store.showNotice("Couldn't add a passkey.")
                        }
                    }
                }
            }
        }
    }

    removing?.let { p ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove this passkey?") },
            text = { Text("You won't be able to log in with it any more.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        removing = null
                        guard.run {
                            vm.repo.removePasskey(p.id)
                            passkeys.refresh()
                            vm.store.load()
                        }
                    },
                ) { Text("Remove", color = c.danger) }
            },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Cancel") } },
        )
    }
    pending?.let { action ->
        ReauthDialog(
            repo = vm.repo,
            onConfirmed = { pending = null; guard.run(action) },
            onDismiss = { pending = null },
        )
    }
}
