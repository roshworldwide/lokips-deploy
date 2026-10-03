package com.lokips.android.core.common

import android.os.SystemClock
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Knows when the app comes back from the background — the feed's "reopen"
 * refresh (client spec, Blank 65 B3) runs then, and only then: never on
 * in-app navigation back to the feed.
 *
 * Fed by [ProcessLifecycleOwner], which reports ON_STOP only once the last
 * activity has been stopped for a moment, so a rotation or a quick dialog
 * doesn't count as leaving. Every return is announced once: the first screen
 * that asks with [consumeReturn] (the feed, as it resumes) gets it; a return
 * nobody claims within the window expires, so walking back to the feed later
 * is ordinary navigation. Main thread only, like the lifecycle callbacks.
 */
@Singleton
class AppForegroundTracker internal constructor(private val clock: () -> Long) : DefaultLifecycleObserver {

    @Inject constructor() : this(SystemClock::elapsedRealtime)

    private var inBackground = false
    private var returnedAt: Long? = null

    /** Called once from Application.onCreate. */
    fun start() = ProcessLifecycleOwner.get().lifecycle.addObserver(this)

    override fun onStop(owner: LifecycleOwner) = movedToBackground()

    override fun onStart(owner: LifecycleOwner) = movedToForeground()

    internal fun movedToBackground() {
        inBackground = true
    }

    internal fun movedToForeground() {
        // The very first start (a cold launch) isn't a return.
        if (!inBackground) return
        inBackground = false
        returnedAt = clock()
    }

    /**
     * True once per return from the background, and only if asked within
     * [windowMs] of it — i.e. by the screen that was showing when the app came
     * back, as it resumes.
     */
    fun consumeReturn(windowMs: Long = RETURN_WINDOW_MS): Boolean {
        val at = returnedAt ?: return false
        returnedAt = null
        return clock() - at <= windowMs
    }

    companion object {
        const val RETURN_WINDOW_MS = 3_000L
    }
}
