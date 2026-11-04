package com.lokips.android.ui.feature.messages

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec Part E, items 2 to 6: the composer's pure rules (nothing here needs a device). */
class MessageComposerTest {
    // E2: camera and mic show for an empty or whitespace-only field; any other text shows send.
    @Test fun barShowsSendOnlyForRealText() {
        assertFalse(showsSend(""))
        assertFalse(showsSend("   \n  "))
        assertTrue(showsSend("See you at 4"))
        assertFalse(showsSend(""))
    }

    // E3: 121 left cancels and 119 does not; 81 up locks and 79 does not; a 0.6 s hold is discarded.
    @Test fun voiceGestureThresholds() {
        assertEquals(VoiceSlide.Cancel, voiceSlide(-121f, 0f))
        assertEquals(VoiceSlide.None, voiceSlide(-119f, 0f))
        assertEquals(VoiceSlide.Lock, voiceSlide(0f, -81f))
        assertEquals(VoiceSlide.None, voiceSlide(0f, -79f))
        assertTrue(voiceTooShort(0.6))
        assertFalse(voiceTooShort(1.0))
    }

    // E4: 37 seconds at 20 samples a second come out as exactly 64 values from 0 to 100; silence stays near 0.
    @Test fun waveformIs64BarsInRange() {
        val loud = List(37 * 20) { (it * 7) % 101 }
        val bars = waveformBars(loud)
        assertEquals(64, bars.size)
        assertTrue(bars.all { it in 0..100 })
        val silence = waveformBars(List(37 * 20) { levelOf(0) })
        assertEquals(64, silence.size)
        assertTrue(silence.all { it <= 5 })
        assertEquals(64, waveformBars(emptyList()).size)
        assertEquals(64, waveformBars(listOf(40, 50)).size)
    }

    @Test fun levelMapsMinusFiftyToZeroDbfsOntoZeroToHundred() {
        assertEquals(0, levelOf(0))
        assertEquals(100, levelOf(32767))
        assertTrue(levelOf(300) in 1..99)
    }

    // E5: Send needs a question and two different, non-empty options.
    @Test fun pollNeedsQuestionAndTwoDifferentOptions() {
        assertFalse(pollReady("Which day?", listOf("Sunday", "", "")))
        assertFalse(pollReady("Which day?", listOf("Sunday", " sunday ", "")))
        assertFalse(pollReady("", listOf("Sunday", "Monday")))
        assertTrue(pollReady("Which day?", listOf("Sunday", "Monday", "")))
        assertEquals(setOf(1), duplicateRows(listOf("Sunday", " sunday ", "")))
    }

    @Test fun pollNeverGrowsPastTwelveRows() {
        assertTrue(growsPollRow(3, "Monday"))
        assertFalse(growsPollRow(3, " "))
        assertFalse(growsPollRow(MessageLimits.POLL_OPTIONS_MAX, "Monday"))
        assertEquals(12, MessageLimits.POLL_OPTIONS_MAX)
        assertEquals(2, MessageLimits.POLL_OPTIONS_MIN)
        assertEquals(100, MessageLimits.POLL_OPTION_MAX)
        assertEquals(200, MessageLimits.POLL_QUESTION_MAX)
    }

    // Drag to reorder: pulling a row past half of its neighbour's height moves it, and it never takes the empty last row.
    @Test fun reorderMovesPastHalfAHeight() {
        val heights = listOf(60f, 60f, 60f, 60f)
        assertEquals(0 to 29f, reorderTarget(0, 29f, heights, 3))
        assertEquals(1 to -29f, reorderTarget(0, 31f, heights, 3))
        assertEquals(0 to 0f, reorderTarget(1, -60f, heights, 3))
        assertEquals(2 to 0f, reorderTarget(0, 120f, heights, 3))
        assertEquals(2 to 100f, reorderTarget(2, 100f, heights, 2))
    }

    // E6: what may be sent as a file.
    @Test fun fileTypes() {
        for (bad in listOf("apk", "exe", "html", "svg")) assertFalse(bad in MessageLimits.FILE_EXTENSIONS)
        for (good in listOf("pdf", "docx", "zip", "heic")) assertTrue(good in MessageLimits.FILE_EXTENSIONS)
        assertTrue(101L * 1024 * 1024 > MessageLimits.FILE_MAX_BYTES)
        assertFalse(2L * 1024 * 1024 > MessageLimits.FILE_MAX_BYTES)
    }

    @Test fun limitsMatchA13() {
        assertEquals(2160, MessageLimits.PHOTO_MAX_LONG_SIDE_PX)
        assertEquals(80, MessageLimits.PHOTO_JPEG_QUALITY)
        assertEquals(60, MessageLimits.CAMERA_VIDEO_MAX_SEC)
        assertEquals(10, MessageLimits.PICKER_MAX_ITEMS)
        assertEquals(200L * 1024 * 1024, MessageLimits.VIDEO_MAX_BYTES)
        assertEquals(600, MessageLimits.VIDEO_MAX_SEC)
        assertEquals(600.0, MessageLimits.VOICE_MAX_SEC, 0.0)
        assertEquals(64, MessageLimits.VOICE_WAVEFORM_BARS)
    }
}
