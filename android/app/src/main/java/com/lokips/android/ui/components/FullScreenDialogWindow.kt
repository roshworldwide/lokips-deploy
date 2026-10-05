package com.lokips.android.ui.components

import android.os.Build
import android.view.WindowManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat

/**
 * Makes the [androidx.compose.ui.window.Dialog] window a real full-screen,
 * edge-to-edge window on every API level, so the content's own inset padding
 * is what positions it — the recipe material3's ModalBottomSheet uses for its
 * dialog. Used by the reply composer (`XReplyModal`) and the full-screen
 * photo viewer ([ImageViewer]); call it first inside the Dialog's content,
 * with `DialogProperties(usePlatformDefaultWidth = true,
 * decorFitsSystemWindows = false)` — with `usePlatformDefaultWidth = false`
 * Compose measures the content against `screenHeightDp` instead of the window.
 *
 * Why this is needed: Compose's Dialog only gets a non-floating window below
 * API 31. From 31 on it is a floating window the system insets by the status
 * and navigation bars, so `systemBarsPadding()` inside it sees zero and the
 * keyboard is handled by the platform's adjustUnspecified heuristics (pan vs
 * resize) on top of imePadding(). Worse, on Android 15+ `screenHeightDp`
 * (what Compose sizes the content to when usePlatformDefaultWidth = false)
 * INCLUDES the bars, so the content became taller than the inset window and
 * the footer's bottom rows were clipped under the window edge — the "reply
 * permission row sitting on the home indicator, toolbar cut off" bug.
 *
 *  - MATCH_PARENT + fitInsetsTypes = 0: the window covers the display and
 *    lays out under the bars, so real insets are dispatched to Compose.
 *  - SOFT_INPUT_ADJUST_NOTHING (30+): the IME is an inset for imePadding /
 *    safeDrawing to consume, not a window resize/pan by the framework.
 *    Below 30 Compose already sets ADJUST_RESIZE, which is what AndroidX
 *    needs to synthesise IME insets there — left alone.
 *  - Transparent bars + light/dark icon appearance ([lightBars]): parity
 *    with the Activity's enableEdgeToEdge(), so the content looks like a
 *    screen, not a sheet with black strips.
 */
@Composable
internal fun FullScreenDialogWindow(lightBars: Boolean) {
    val view = LocalView.current
    val window = (view.parent as? DialogWindowProvider)?.window ?: return
    DisposableEffect(window, lightBars) {
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        window.attributes = window.attributes.apply {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) fitInsetsTypes = 0
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            @Suppress("DEPRECATION")
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
        }
        // Deprecated (and always transparent) from API 35; still what draws the
        // bars on 24-34, where the platform dialog theme paints them black.
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        @Suppress("DEPRECATION")
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = lightBars
            isAppearanceLightNavigationBars = lightBars
        }
        onDispose { }
    }
}
