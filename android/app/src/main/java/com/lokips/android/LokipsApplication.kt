package com.lokips.android

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.os.Build
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.gif.AnimatedImageDecoder
import coil3.gif.GifDecoder
import coil3.video.VideoFrameDecoder
import com.lokips.android.core.common.AppForegroundTracker
import com.lokips.android.core.push.notificationSoundUri
import com.lokips.android.store.DataSaverInterceptor
import dagger.hilt.android.HiltAndroidApp
import javax.inject.Inject

/**
 * Application entry — Hilt root. Firebase auto-initializes via FirebaseInitProvider
 * ONLY when a valid `google-services.json` is present; without it the app still
 * launches normally (push is guarded everywhere). See PLAY_STORE_READINESS.md.
 *
 * Also the app-wide Coil [SingletonImageLoader.Factory]: registers the
 * `coil-video` frame decoder so an `AsyncImage` pointed at a video URL renders
 * its first frame (feed video posters) instead of failing to decode. Network
 * fetching (coil-network-okhttp) still auto-registers via Coil's service loader.
 */
@HiltAndroidApp
class LokipsApplication : Application(), SingletonImageLoader.Factory {

    @Inject lateinit var foregroundTracker: AppForegroundTracker
    @Inject lateinit var eventPoster: com.lokips.android.core.analytics.EventPoster
    @Inject lateinit var inviteStore: com.lokips.android.core.refer.ReferInviteStore

    override fun newImageLoader(context: PlatformContext): ImageLoader =
        ImageLoader.Builder(context)
            .components {
                add(VideoFrameDecoder.Factory())
                // Animated GIFs (message GIFs): the platform decoder from API 28, Coil's own below.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) add(AnimatedImageDecoder.Factory()) else add(GifDecoder.Factory())
                // Settings > Media and data > Data saver: smaller decodes on mobile data.
                add(DataSaverInterceptor(context))
            }
            .build()

    override fun onCreate() {
        super.onCreate()
        createDefaultNotificationChannel()
        // Before any activity starts, so the first ON_START is seen as a launch.
        foregroundTracker.start()
        eventPoster.start()
        // Play only hands out the install referrer for a short window after
        // install, so an invite code that came through the store has to be
        // read now, not when sign-up is reached.
        inviteStore.readInstallReferrerOnce()
    }

    /**
     * A NotificationChannel's sound (and vibration, lights, importance-if-
     * user-modified) is frozen the first time its id is created — a later
     * createNotificationChannel() call on the SAME id silently ignores a new
     * setSound(). Every device that has ever launched the app already has
     * "lokips_default" registered soundless, so the only way to give
     * existing installs the custom tone is a NEW channel id (bumped in
     * strings.xml to "lokips_alerts_v2").
     *
     * Order matters: read the user's own importance choice off the legacy
     * channel BEFORE deleting it, and carry it forward — otherwise a user
     * who had muted the app is silently un-muted by this migration.
     */
    private fun createDefaultNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return

            val legacy = manager.getNotificationChannel(LEGACY_CHANNEL_ID)
            val importance = legacy?.importance
                ?.takeIf { it != NotificationManager.IMPORTANCE_UNSPECIFIED }
                ?: NotificationManager.IMPORTANCE_DEFAULT

            val channel = NotificationChannel(
                getString(R.string.default_notification_channel_id),
                getString(R.string.default_notification_channel_name),
                importance,
            ).apply {
                setSound(
                    notificationSoundUri(),
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build(),
                )
            }
            manager.createNotificationChannel(channel)

            // Only retire the legacy channel AFTER the replacement exists and
            // has inherited its importance.
            runCatching { manager.deleteNotificationChannel(LEGACY_CHANNEL_ID) }
        }
    }

    private companion object {
        const val LEGACY_CHANNEL_ID = "lokips_default"
    }
}
