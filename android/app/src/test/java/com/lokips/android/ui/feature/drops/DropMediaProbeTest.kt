package com.lokips.android.ui.feature.drops

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The pure parts of the on-device colour and poster work: the average, the parse, the sizes. */
class DropMediaProbeTest {
    @Test fun `the average is the mean of each channel`() {
        assertEquals("#7F7F7F", averageColorHex(intArrayOf(0xFF000000.toInt(), 0xFFFFFFFF.toInt())))
        assertEquals("#6B4A2E", averageColorHex(intArrayOf(0xFF6B4A2E.toInt())))
        assertNull(averageColorHex(IntArray(0)))
    }

    @Test fun `a colour reads back as opaque ARGB, and junk is ignored`() {
        assertEquals(0xFF6B4A2E.toInt(), parseDropColor("#6b4a2e"))
        assertEquals(0xFFFFFFFF.toInt(), parseDropColor("#FFFFFF"))
        assertNull(parseDropColor(null))
        assertNull(parseDropColor("6B4A2E"))
        assertNull(parseDropColor("#6B4A2"))
        assertNull(parseDropColor("#-12345"))
        assertNull(parseDropColor("#GGGGGG"))
    }

    @Test fun `the colour sample keeps at least 32 px on the long side`() {
        assertEquals(1, sampleFor(40))
        assertEquals(64, sampleFor(2160))
        assertEquals(1, sampleFor(10))
    }

    @Test fun `sizes shrink and never grow`() {
        assertEquals(30 to 20, fitLongSide(30, 20, 32))
        assertEquals(18 to 32, fitLongSide(1080, 1920, 32))
        assertEquals(360 to 640, fitWidth(1080, 1920, 360))
        assertEquals(360 to 203, fitWidth(1920, 1080, 360))
        assertEquals(200 to 300, fitWidth(200, 300, 360))
    }
}
