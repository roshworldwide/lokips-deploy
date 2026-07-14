package com.lokips.android.core.push

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.lokips.android.MainActivity
import com.lokips.android.R

private const val EXTRA_PUSH_TYPE = "lokips.push.type"
private const val EXTRA_PUSH_POST_ID = "lokips.push.postId"
private const val EXTRA_PUSH_CONVO_ID = "lokips.push.conversationId"
private const val EXTRA_PUSH_ACTOR_ID = "lokips.push.actorId"

/**
 * Builds + posts an FCM notification whose tap re-opens [MainActivity] carrying the
 * [PushPayload] as intent extras; MainActivity hands it to [DeepLinkBus] for routing
 * (mirrors iOS `AppDelegate.didReceive` → `routeFromPush`). No-ops if the user hasn't
 * granted POST_NOTIFICATIONS.
 */
object NotificationPublisher {

    fun show(context: Context, title: String, body: String, payload: PushPayload?) {
        // POST_NOTIFICATIONS (33+) must be granted; also respect a user-disabled channel.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return

        val tapIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            payload?.let {
                putExtra(EXTRA_PUSH_TYPE, it.type)
                putExtra(EXTRA_PUSH_POST_ID, it.postId)
                putExtra(EXTRA_PUSH_CONVO_ID, it.conversationId)
                putExtra(EXTRA_PUSH_ACTOR_ID, it.actorId)
            }
        }
        val requestCode = payload?.hashCode() ?: 0
        val pending = PendingIntent.getActivity(
            context,
            requestCode,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(
            context,
            context.getString(R.string.default_notification_channel_id),
        )
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(pending)
            .build()

        runCatching { manager.notify(requestCode, notification) }
    }

    /** Decode a tap intent's extras back into a [PushPayload] (null if not a push tap). */
    fun payloadFromIntent(intent: Intent?): PushPayload? {
        val type = intent?.getStringExtra(EXTRA_PUSH_TYPE) ?: return null
        return PushPayload(
            type = type,
            postId = intent.getStringExtra(EXTRA_PUSH_POST_ID),
            conversationId = intent.getStringExtra(EXTRA_PUSH_CONVO_ID),
            actorId = intent.getStringExtra(EXTRA_PUSH_ACTOR_ID),
        )
    }
}
