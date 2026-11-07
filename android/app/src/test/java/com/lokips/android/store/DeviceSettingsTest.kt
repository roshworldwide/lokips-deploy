package com.lokips.android.store

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * Item 1, B8: what the players and uploads read. The network-dependent halves
 * (Wi-Fi only, Data saver on mobile data) need a connectivity shadow and are not
 * asserted here; these are the answers that do not depend on the network.
 */
@RunWith(RobolectricTestRunner::class)
class DeviceSettingsTest {
    private val context get() = RuntimeEnvironment.getApplication()

    @Test
    fun `autoplay never means no, always means yes`() {
        DeviceSettings.putString(context, "media.autoplay", "never")
        assertFalse(DeviceSettings.autoplayAllowed(context))
        DeviceSettings.putString(context, "media.autoplay", "always")
        DeviceSettings.putBool(context, "media.data_saver", false)
        assertTrue(DeviceSettings.autoplayAllowed(context))
    }

    @Test
    fun `reduce motion follows the choice`() {
        DeviceSettings.putString(context, "a11y.reduce_motion", "on")
        assertTrue(DeviceSettings.reduceMotion(context))
    }

    @Test
    fun `standard upload quality is today's 2048 px at 85`() {
        DeviceSettings.putString(context, "media.upload_quality", "standard")
        assertEquals(2048, DeviceSettings.uploadMaxEdge(context))
        assertEquals(85, DeviceSettings.uploadJpegQuality(context))
    }

    @Test
    fun `captions are on until the account says otherwise`() {
        DeviceSettings.mirrorCaptions(context, false)
        assertFalse(DeviceSettings.captions(context))
        DeviceSettings.mirrorCaptions(context, true)
        assertTrue(DeviceSettings.captions(context))
    }

    @Test
    fun `sizes are formatted the way the Storage page reads`() {
        assertEquals("312 MB", DeviceStorage.format(312L * 1024 * 1024))
        assertEquals("0 KB", DeviceStorage.format(0))
    }
}
