package com.lokips.android.ui.feature.search

import com.lokips.android.data.model.HeroCard
import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as web `SearchPage.test.tsx` — the two clients must draw the same line. */
class HeroCardsTest {
    @Test
    fun `a sparkline spans its own min to max rising up the box, a flat week is a mid-line`() {
        assertEquals(listOf(2f to 22f, 24f to 12f, 46f to 2f), sparkPoints(listOf(0, 1, 2), 48f, 24f, 2f))
        assertEquals(listOf(2f to 12f, 46f to 12f), sparkPoints(listOf(3, 3), 48f, 24f, 2f))
    }

    @Test
    fun `card tags are its hashtags then extra chips, de-duplicated ignoring case, at most 4`() {
        assertEquals(listOf("#Delhi", "#Jantarmantar"), cardTags(HeroCard(hashtag = "#Delhi #Jantarmantar")))
        assertEquals(
            listOf("#Delhi", "#CECresign", "Politics", "Live"),
            cardTags(HeroCard(hashtag = "Delhi, #CECresign", chips = listOf("#delhi", "Politics", "Live", "Extra"))),
        )
        assertEquals(listOf("Finance", "Mint"), cardTags(HeroCard(chips = listOf("Finance", "Mint"))))
    }
}
