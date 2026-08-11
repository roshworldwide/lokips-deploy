package com.lokips.android

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.video.VideoFrameDecoder
import dagger.hilt.android.HiltAndroidApp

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

    override fun newImageLoader(context: PlatformContext): ImageLoader =
        ImageLoader.Builder(context)
            .components { add(VideoFrameDecoder.Factory()) }
            .build()

    override fun onCreate() {
        super.onCreate()
        createDefaultNotificationChannel()
    }

    private fun createDefaultNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return
            val channel = NotificationChannel(
                getString(R.string.default_notification_channel_id),
                getString(R.string.default_notification_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT,
            )
            manager.createNotificationChannel(channel)
        }
    }
}
