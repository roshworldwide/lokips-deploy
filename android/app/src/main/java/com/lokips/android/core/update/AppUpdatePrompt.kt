package com.lokips.android.core.update

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import com.lokips.android.ui.components.LocalToastController
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * "You're on an old version — update" whenever the app is opened, through Google
 * Play.
 *
 * Play itself is the source of truth for what the latest version is, so there is
 * no backend endpoint and no version number to keep in step — which matters in a
 * repo that already has three independently drifting version lines (see
 * `context/monorepo.md`). The trade is that this only speaks for a build Play
 * installed: a debug or sideloaded APK gets [UpdateAvailability.UPDATE_NOT_AVAILABLE]
 * and stays silent.
 *
 * The prompt is the app's own dialog (so it says what is happening in the app's
 * words), and **Update** does the least work for the person:
 *   1. Play's in-app update — one confirmation inside Play's own sheet, then it
 *      downloads, installs and reopens Lokips by itself;
 *   2. if Play will not run one (its flows can be refused for a device or a
 *      release), the Play Store page for Lokips, where "Update" is one tap.
 */
object AppUpdatePolicy {

    /**
     * Play's `updatePriority` is set per release in the Publishing API (0-5).
     * At 4 the release is "you really want everyone on this".
     */
    const val BLOCKING_PRIORITY = 4

    /** A build this many days behind must update, whatever its priority. */
    const val BLOCKING_STALENESS_DAYS = 7

    /** Which Play flow the Update button starts. */
    enum class Kind { IMMEDIATE, FLEXIBLE }

    /**
     * True when the dialog has no "Not now": a release marked critical, or a build
     * that has been left behind for a week. Pure, so it is unit-tested without Play.
     *
     * @param stalenessDays Play's `clientVersionStalenessDays`, null when unknown
     *   (Play omits it for a release it has not tracked long enough) — which reads
     *   as fresh, never as "0 days" and never as stale.
     */
    fun mustUpdate(priority: Int, stalenessDays: Int?): Boolean =
        priority >= BLOCKING_PRIORITY || (stalenessDays ?: 0) >= BLOCKING_STALENESS_DAYS

    /**
     * The Play flow to start, or null when Play will run neither — then the caller
     * opens the store page instead. IMMEDIATE is preferred: it updates and reopens
     * the app in one go. FLEXIBLE downloads in the background and then needs
     * `completeUpdate()`, which the effect below calls.
     */
    fun flow(immediateAllowed: Boolean, flexibleAllowed: Boolean): Kind? = when {
        immediateAllowed -> Kind.IMMEDIATE
        flexibleAllowed -> Kind.FLEXIBLE
        else -> null
    }
}

/**
 * "Not now" lasts until the app's process dies, so the prompt is back the next
 * time Lokips is opened but does not nag every time you return to it in the same
 * sitting. A process-level flag, not a preference: nothing needs to survive a restart.
 */
internal object UpdateSession {
    @Volatile
    var postponed: Boolean = false
}

/** The Play listing for this app: the Play Store app when there is one, its web page otherwise. */
fun openPlayStore(context: Context) {
    val id = context.packageName
    fun view(uri: String) = context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    runCatching { view("market://details?id=$id") }
        .onFailure { runCatching { view("https://play.google.com/store/apps/details?id=$id") } }
}

/** An update Play says exists, and whether this build may not wave it away. */
private class UpdateOffer(val info: AppUpdateInfo, val blocking: Boolean)

/**
 * Drop this once, high in the tree, where it runs whatever the auth phase. It draws
 * the dialog and nothing else.
 *
 * Every Play Core call is wrapped: the library throws on a device with no Play
 * Services, and a missing update prompt must never be a crash on launch.
 */
@Composable
fun AppUpdateEffect() {
    ForcedUpdateDialog()
    PlayUpdateEffect()
}

/** Set by the network layer when the server answers 426: this build is no longer allowed in. */
object ForcedUpdate {
    val required = MutableStateFlow(false)
}

/** The server refused this build. No "Not now"; Update goes to the Play listing. */
@Composable
private fun ForcedUpdateDialog() {
    val forced by ForcedUpdate.required.collectAsState()
    if (!forced) return
    val context = LocalContext.current
    UpdateDialog(blocking = true, onUpdate = { openPlayStore(context) }, onLater = {})
}

@Composable
private fun PlayUpdateEffect() {
    val context = LocalContext.current
    val activity = context as? Activity ?: return
    val toasts = LocalToastController.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val manager = remember(activity) {
        runCatching { AppUpdateManagerFactory.create(activity) }.getOrNull()
    } ?: return
    var offer by remember { mutableStateOf<UpdateOffer?>(null) }

    // Play reports the result of its own sheet here. Nothing to do with it: finishing an
    // immediate update restarts the app, and backing out leaves the dialog where it was.
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { }

    // FLEXIBLE only (the fallback flow): Play downloads in the background and hands us
    // DOWNLOADED, and the install does not happen until completeUpdate() is called.
    DisposableEffect(manager) {
        val listener = InstallStateUpdatedListener { state ->
            if (state.installStatus() == InstallStatus.DOWNLOADED) {
                toasts.show("Update ready. Restarting Lokips to finish.")
                runCatching { manager.completeUpdate() }
            }
        }
        runCatching { manager.registerListener(listener) }
        onDispose { runCatching { manager.unregisterListener(listener) } }
    }

    // The check. A newly added observer is caught up to the current state, so this runs on
    // the launch's own first resume as well as every return from the background.
    DisposableEffect(lifecycleOwner, manager) {
        val observer = LifecycleEventObserver { _, event ->
            if (event != Lifecycle.Event.ON_RESUME) return@LifecycleEventObserver
            runCatching {
                manager.appUpdateInfo.addOnSuccessListener { info ->
                    when (info.updateAvailability()) {
                        // An IMMEDIATE flow that was interrupted (the process died mid-update)
                        // leaves Play waiting; without this the app can sit half-updated.
                        UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS ->
                            manager.start(info, AppUpdatePolicy.Kind.IMMEDIATE, launcher)
                        UpdateAvailability.UPDATE_AVAILABLE -> {
                            val blocking = AppUpdatePolicy.mustUpdate(info.updatePriority(), info.clientVersionStalenessDays())
                            if (blocking || !UpdateSession.postponed) offer = UpdateOffer(info, blocking)
                        }
                        else -> Unit
                    }
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    offer?.let { o ->
        UpdateDialog(
            blocking = o.blocking,
            onUpdate = {
                val kind = AppUpdatePolicy.flow(
                    immediateAllowed = o.info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE),
                    flexibleAllowed = o.info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE),
                )
                val started = kind != null && manager.start(o.info, kind, launcher)
                if (!started) openPlayStore(context)
                // A dismissible prompt is spent once you act on it; a required one stays up
                // until the update is actually installed.
                if (!o.blocking) offer = null
            },
            onLater = {
                UpdateSession.postponed = true
                offer = null
            },
        )
    }
}

@Composable
private fun UpdateDialog(blocking: Boolean, onUpdate: () -> Unit, onLater: () -> Unit) {
    AlertDialog(
        onDismissRequest = { if (!blocking) onLater() },
        properties = DialogProperties(dismissOnBackPress = !blocking, dismissOnClickOutside = !blocking),
        title = { Text("Update Lokips") },
        text = {
            Text(
                if (blocking) {
                    "This version of Lokips is out of date and no longer supported. Update to keep using the app."
                } else {
                    "You're using an older version of Lokips. Update to get the latest features and fixes."
                },
            )
        },
        confirmButton = { TextButton(onClick = onUpdate) { Text("Update") } },
        dismissButton = { if (!blocking) TextButton(onClick = onLater) { Text("Not now") } },
    )
}

/** Starts Play's flow; false when Play would not (so the caller falls back to the store page). */
private fun AppUpdateManager.start(
    info: AppUpdateInfo,
    kind: AppUpdatePolicy.Kind,
    launcher: ActivityResultLauncher<IntentSenderRequest>,
): Boolean {
    val type = when (kind) {
        AppUpdatePolicy.Kind.IMMEDIATE -> AppUpdateType.IMMEDIATE
        AppUpdatePolicy.Kind.FLEXIBLE -> AppUpdateType.FLEXIBLE
    }
    return runCatching {
        startUpdateFlowForResult(info, launcher, AppUpdateOptions.newBuilder(type).build())
    }.getOrDefault(false)
}
