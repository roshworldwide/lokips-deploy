package com.lokips.android.core.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.lokips.android.store.PushTokenStore
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

/**
 * FCM entry point — the Android parallel of the APNs handling in iOS
 * `AppDelegate` + `PushTokenStore`. Inert unless `google-services.json` is
 * configured (the system simply never starts this service without Firebase).
 *
 * Phase 0 scope: forward token rotations to [PushTokenStore]. Notification
 * display + post-tap deep-link routing (via [PushPayload]) land in Phase 5.
 */
@AndroidEntryPoint
class LokipsFirebaseMessagingService : FirebaseMessagingService() {

    @Inject lateinit var pushTokenStore: PushTokenStore

    override fun onNewToken(token: String) {
        pushTokenStore.onNewToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        // TODO(push-phase5): build a notification channel + notification and
        // attach PushPayload.from(message.data) for tap routing.
    }
}
