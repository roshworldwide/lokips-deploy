package com.lokips.android.core.common

import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The feed page is shuffled outright (client 2026-08-16). What still has to hold
 * is that nothing is lost or duplicated, and that the result genuinely varies —
 * the complaint that produced this was a shuffle that kept landing on the same
 * arrangement because posts were pinned inside fixed blocks of four.
 */
class FeedShuffleTest {

    private val page = (0 until 40).map { "p$it" }

    @Test
    fun `every post survives exactly once`() {
        val out = FeedShuffle.apply(page, random = Random(1))
        assertEquals(page.size, out.size)
        assertEquals(page.toSet(), out.toSet())
        assertEquals(page.size, out.distinct().size)
    }

    @Test
    fun `empty and single-item pages pass through`() {
        assertEquals(emptyList<String>(), FeedShuffle.apply(emptyList<String>()))
        assertEquals(listOf("only"), FeedShuffle.apply(listOf("only")))
    }

    @Test
    fun `different draws give different orders`() {
        val first = FeedShuffle.apply(page, random = Random(1))
        val second = FeedShuffle.apply(page, random = Random(2))
        assertNotEquals(first, second)
    }

    /**
     * The regression, stated as the old shuffle's own limit: under fixed windows
     * a post could never leave its block of four, so the first four slots held a
     * constant set. Any post must now be able to reach any position.
     */
    @Test
    fun `a post from the far end of the page can reach the top`() {
        val last = page.last()
        val reachedTop = (1..200).any { seed ->
            FeedShuffle.apply(page, random = Random(seed)).first() == last
        }
        assertTrue("the last post never reached position 0 — the shuffle is still bounded", reachedTop)
    }

    @Test
    fun `the order is not simply the server's`() {
        val differed = (1..40).count { seed -> FeedShuffle.apply(page, random = Random(seed)) != page }
        assertEquals("a full shuffle of 40 posts should never reproduce the input", 40, differed)
    }
}
