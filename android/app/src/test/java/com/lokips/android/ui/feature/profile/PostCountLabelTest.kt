package com.lokips.android.ui.feature.profile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PostCountLabelTest {
    @Test
    fun `server total wins, else loaded count with plus while more pages exist`() {
        assertNull(postCountLabel(total = null, loaded = 0, hasMore = true))
        assertEquals("20+ posts", postCountLabel(total = null, loaded = 20, hasMore = true))
        assertEquals("1 post", postCountLabel(total = 1, loaded = 0, hasMore = true))
        assertEquals("3 posts", postCountLabel(total = null, loaded = 3, hasMore = false))
    }
}
