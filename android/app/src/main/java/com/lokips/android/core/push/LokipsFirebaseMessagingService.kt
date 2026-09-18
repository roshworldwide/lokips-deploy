package com.lokips.android.core.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.lokips.android.R
import com.lokips.android.store.PushTokenStore
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class LokipsFirebaseMessagingService : FirebaseMessagingService() {

    @Inject lateinit var pushTokenStore: PushTokenStore

    override fun onNewToken(token: String) {
        pushTokenStore.onNewToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val payload = PushPayload.from(message.data)
        val title = message.notification?.title ?: message.data["title"] ?: getString(R.string.app_name)
        val body = message.notification?.body ?: message.data["body"] ?: return
        NotificationPublisher.show(applicationContext, title, body, payload)
    }
}
