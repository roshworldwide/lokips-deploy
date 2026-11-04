package com.lokips.android.ui.feature.settings

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Item 1, A6.5: the server's `qrModules` becomes a grid, or nothing — never a half-drawn code. */
class QrGridTest {
    @Test
    fun `a square of ones and zeros is a grid`() {
        val grid = QrGrid.parse(listOf("101", "010", "101"))
        assertNotNull(grid)
        assertEquals(3, grid!!.size)
        assertTrue(grid[0][0])
        assertFalse(grid[0][1])
        assertTrue(grid[1][1])
        assertTrue(grid[2][2])
    }

    @Test
    fun `anything else is no grid, and the screen falls back to the key`() {
        assertNull(QrGrid.parse(null))
        assertNull(QrGrid.parse(emptyList()))
        // Not square.
        assertNull(QrGrid.parse(listOf("101", "010")))
        assertNull(QrGrid.parse(listOf("10", "01", "10")))
        // Not modules.
        assertNull(QrGrid.parse(listOf("1x", "01")))
        // Larger than the largest QR code (177 modules a side).
        val tooBig = List(178) { "0".repeat(178) }
        assertNull(QrGrid.parse(tooBig))
        assertNotNull(QrGrid.parse(List(177) { "1".repeat(177) }))
    }
}
