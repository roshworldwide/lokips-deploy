package com.lokips.android.ui.feature.videos

import org.junit.Assert.assertEquals
import org.junit.Test

/** Where a touch on the reel's progress bar lands in the video. */
class ReelScrubberTest {
    @Test fun touch_maps_to_its_share_of_the_bar() {
        assertEquals(0f, scrubFractionAt(0f, 400), 0f)
        assertEquals(0.25f, scrubFractionAt(100f, 400), 0f)
        assertEquals(1f, scrubFractionAt(400f, 400), 0f)
    }

    @Test fun dragging_past_either_end_clamps() {
        assertEquals(0f, scrubFractionAt(-50f, 400), 0f)
        assertEquals(1f, scrubFractionAt(900f, 400), 0f)
    }

    @Test fun an_unmeasured_bar_seeks_nowhere_past_the_start() {
        assertEquals(0f, scrubFractionAt(120f, 0), 0f)
    }

    @Test fun a_point_on_the_bar_maps_to_that_share_of_the_clip() {
        assertEquals(0L, positionAt(0f, 30_000))
        assertEquals(7_500L, positionAt(0.25f, 30_000))
        assertEquals(30_000L, positionAt(1f, 30_000))
        assertEquals(30_000L, positionAt(1.4f, 30_000))
    }
}
