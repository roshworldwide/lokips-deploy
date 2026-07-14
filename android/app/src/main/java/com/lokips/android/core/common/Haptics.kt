package com.lokips.android.core.common

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Light affirmative haptic for like/repost/follow — port of iOS `Haptics`.
 * An interface so stores depending on it (e.g. [com.lokips.android.store.FeedStore])
 * stay unit-testable without an Android Context.
 */
interface Haptics {
    fun lightTap()
}

@Singleton
class AndroidHaptics @Inject constructor(
    @ApplicationContext private val context: Context,
) : Haptics {
    private val vibrator: Vibrator? by lazy {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    override fun lightTap() {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            v.vibrate(VibrationEffect.createOneShot(10, 60))
        } else {
            @Suppress("DEPRECATION")
            v.vibrate(10)
        }
    }
}
