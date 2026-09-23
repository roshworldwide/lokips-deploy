package com.lokips.android.core.push

import android.Manifest
import android.app.PendingIntent
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.lokips.android.MainActivity
import com.lokips.android.R
import java.util.concurrent.atomic.AtomicInteger

private const val EXTRA_PUSH_TYPE = "lokips.push.type"
private const val EXTRA_PUSH_POST_ID = "lokips.push.postId"
private const val EXTRA_PUSH_CONVO_ID = "lokips.push.conversationId"
private const val EXTRA_PUSH_ACTOR_ID = "lokips.push.actorId"

/**
 * The custom notification sound (res/raw/notification.mp3), addressed by its
 * resolved R id rather than a hand-built "raw/notification" path string — the
 * release resource shrinker traces the former and can strip the latter.
 * Authority MUST be [Context.getPackageName] (`com.lokips.app`), NOT this
 * module's namespace (`com.lokips.android`, the R/BuildConfig package) — an
 * android.resource:// URI with the wrong authority resolves to nothing and
 * fails silently to the system default sound.
 */
fun Context.notificationSoundUri(): Uri = Uri.Builder()
    .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
    .authority(packageName)
    .appendPath(R.raw.notification.toString())
    .build()

/**
 * Builds + posts an FCM notification whose tap re-opens [MainActivity] carrying the
 * [PushPayload] as intent extras; MainActivity hands it to [DeepLinkBus] for routing
 * (mirrors iOS `AppDelegate.didReceive` → `routeFromPush`). No-ops if the user hasn't
 * granted POST_NOTIFICATIONS.
 */
object NotificationPublisher {

    // Fallback id sequence for pushes with no `type` (payload == null), so
    // they no longer collapse onto a single shared id of 0.
    private val fallbackIds = AtomicInteger(1)

    fun show(context: Context, title: String, body: String, payload: PushPayload?) {
        // POST_NOTIFICATIONS (33+) must be granted; also respect a user-disabled channel.
        // Each early return below is "push received but not displayed" — the
        // case a server log can never show — so each says why.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            Log.w(PUSH_LOG_TAG, "notification.skipped type=${payload?.type} reason=permission_not_granted")
            return
        }
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) {
            Log.w(PUSH_LOG_TAG, "notification.skipped type=${payload?.type} reason=notifications_disabled")
            return
        }
        val channelId = context.getString(R.string.default_notification_channel_id)
        if (manager.getNotificationChannel(channelId)?.importance == NotificationManagerCompat.IMPORTANCE_NONE) {
            Log.w(PUSH_LOG_TAG, "notification.skipped type=${payload?.type} reason=channel_blocked")
            return
        }

        val tapIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            payload?.let {
                putExtra(EXTRA_PUSH_TYPE, it.type)
                putExtra(EXTRA_PUSH_POST_ID, it.postId)
                putExtra(EXTRA_PUSH_CONVO_ID, it.conversationId)
                putExtra(EXTRA_PUSH_ACTOR_ID, it.actorId)
            }
        }
        val requestCode = notificationId(payload)
        val pending = PendingIntent.getActivity(
            context,
            requestCode,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(pending)
            // Honoured on API 24-25 only (no channels below 26, and
            // NotificationCompat does not synthesize this from the channel
            // there); a harmless no-op on 26+, where the channel's own sound
            // — set once in LokipsApplication — always wins. Do NOT also call
            // setDefaults(DEFAULT_SOUND): it would override this on 24-25.
            .setSound(context.notificationSoundUri())
            .build()

        runCatching { manager.notify(requestCode, notification) }
            .onSuccess { Log.i(PUSH_LOG_TAG, "notification.posted id=$requestCode type=${payload?.type}") }
            .onFailure { Log.w(PUSH_LOG_TAG, "notification.failed type=${payload?.type}", it) }
    }

    /**
     * A stable id derived from the payload's own identity, so repeat pushes
     * about the same thing (e.g. more messages in one conversation) replace
     * each other predictably instead of colliding via hashCode() — which
     * previously mapped every payload-less push to the single id 0, and let
     * two unrelated payloads silently overwrite each other's tap routing on
     * a hash collision.
     */
    private fun notificationId(payload: PushPayload?): Int {
        val key = payload
            ?.let { it.type + "|" + (it.conversationId ?: it.postId ?: it.actorId.orEmpty()) }
            ?: return fallbackIds.getAndIncrement()
        return key.hashCode()
    }

    /**
     * Decode a tap intent's extras back into a [PushPayload] (null if not a push tap).
     *
     * Reads our own `lokips.push.*` extras first — set when [show] built the
     * tap intent itself (foreground delivery, or any data-only send). Falls
     * back to the RAW `type`/`postId`/`conversationId`/`actorId` keys FCM
     * copies verbatim from the message's `data` map onto its own launcher
     * intent when it renders a `notification`-block message itself (app
     * backgrounded or killed) — that path never runs [show], so it never
     * sets the `lokips.push.*` extras, and without this fallback the tap
     * silently failed to deep-link at all.
     */
    fun payloadFromIntent(intent: Intent?): PushPayload? {
        if (intent == null) return null
        val type = intent.getStringExtra(EXTRA_PUSH_TYPE)
            ?: intent.getStringExtra("type")
            ?: return null
        return PushPayload(
            type = type,
            postId = intent.getStringExtra(EXTRA_PUSH_POST_ID) ?: intent.getStringExtra("postId"),
            conversationId = intent.getStringExtra(EXTRA_PUSH_CONVO_ID)
                ?: intent.getStringExtra("conversationId"),
            actorId = intent.getStringExtra(EXTRA_PUSH_ACTOR_ID) ?: intent.getStringExtra("actorId"),
        )
    }
}
