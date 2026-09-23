package com.lokips.android.core.push

import android.util.Log
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.lokips.android.R
import com.lokips.android.store.PushTokenStore
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

/** Shared logcat tag for the whole push path: `adb logcat -s LokipsPush`. */
internal const val PUSH_LOG_TAG = "LokipsPush"

/**
 * FCM entry point — the Android parallel of the APNs handling in iOS
 * `AppDelegate` + `PushTokenStore`. Inert unless `google-services.json` is
 * configured (the system simply never starts this service without Firebase).
 *
 * Forwards token rotations to [PushTokenStore] and renders incoming messages via
 * [NotificationPublisher] (tap → [DeepLinkBus] routing, mirroring iOS `AppDelegate`).
 */
@AndroidEntryPoint
class LokipsFirebaseMessagingService : FirebaseMessagingService() {

    @Inject lateinit var pushTokenStore: PushTokenStore

    override fun onNewToken(token: String) {
        Log.i(PUSH_LOG_TAG, "token.rotated")
        pushTokenStore.onNewToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val payload = PushPayload.from(message.data)
        // `priority` < `originalPriority` means FCM downgraded a high-priority
        // send to normal — the app has used up its App Standby Bucket quota of
        // high-priority messages for the day, and normal-priority data messages
        // are deferred while the device dozes. That is the one delivery
        // failure the server cannot see; the backend's `push.sent` line and
        // this line together tell "not sent" apart from "sent, arrived late".
        Log.i(
            PUSH_LOG_TAG,
            "message.received id=${message.messageId} type=${payload?.type} " +
                "priority=${message.priority} originalPriority=${message.originalPriority} sentTime=${message.sentTime}",
        )
        // Prefer the FCM notification block; fall back to data keys (data-only sends).
        val title = message.notification?.title ?: message.data["title"] ?: getString(R.string.app_name)
        val body = message.notification?.body ?: message.data["body"]
        if (body == null) {
            Log.w(PUSH_LOG_TAG, "message.dropped id=${message.messageId} reason=no_body")
            return
        }
        NotificationPublisher.show(applicationContext, title, body, payload)
    }

    /** FCM discarded pending messages for this device (TTL expiry or the
     *  100-message store limit while offline). Nothing to render; log so a
     *  "missing" push can be attributed. */
    override fun onDeletedMessages() {
        Log.w(PUSH_LOG_TAG, "messages.deleted_by_fcm")
    }
}
