package com.lokips.android.ui.feature.feed

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * A feed impression means the post was actually on screen: at least half of
 * the card visible (or half the screen, for a card taller than the screen).
 */
class PostImpressionVisibilityTest {
    private val screen = 2000

    @Test fun half_of_the_card_visible_counts() {
        assertTrue(isMostlyVisible(1080f, 300f, height = 600, screenHeight = screen))
        assertTrue(isMostlyVisible(1080f, 600f, height = 600, screenHeight = screen))
    }

    @Test fun a_sliver_at_the_edge_does_not_count() {
        assertFalse(isMostlyVisible(1080f, 299f, height = 600, screenHeight = screen))
    }

    @Test fun offscreen_or_unmeasured_never_counts() {
        assertFalse(isMostlyVisible(0f, 0f, height = 600, screenHeight = screen))
        assertFalse(isMostlyVisible(1080f, 0f, height = 600, screenHeight = screen))
        assertFalse(isMostlyVisible(1080f, 300f, height = 0, screenHeight = screen))
    }

    @Test fun a_card_taller_than_the_screen_counts_once_it_fills_half_the_screen() {
        assertTrue(isMostlyVisible(1080f, 1000f, height = 5000, screenHeight = screen))
        assertFalse(isMostlyVisible(1080f, 999f, height = 5000, screenHeight = screen))
    }
}
