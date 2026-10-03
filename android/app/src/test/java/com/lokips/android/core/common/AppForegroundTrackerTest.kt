package com.lokips.android.core.common

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** "The app came back from the background" — announced once, to whoever asks in time. */
class AppForegroundTrackerTest {
    private var now = 0L
    private val tracker = AppForegroundTracker { now }

    @Test fun `a cold launch is not a return`() {
        tracker.movedToForeground()
        assertFalse(tracker.consumeReturn())
    }

    @Test fun `a return is announced once`() {
        tracker.movedToForeground() // launch
        tracker.movedToBackground()
        now = 90_000
        tracker.movedToForeground()
        now += 200
        assertTrue(tracker.consumeReturn())
        assertFalse(tracker.consumeReturn())
    }

    @Test fun `a return nobody claimed in time expires`() {
        tracker.movedToBackground()
        tracker.movedToForeground()
        now += AppForegroundTracker.RETURN_WINDOW_MS + 1
        assertFalse(tracker.consumeReturn())
    }

    @Test fun `each trip to the background counts again`() {
        tracker.movedToBackground()
        tracker.movedToForeground()
        assertTrue(tracker.consumeReturn())
        tracker.movedToBackground()
        tracker.movedToForeground()
        assertTrue(tracker.consumeReturn())
    }
}
