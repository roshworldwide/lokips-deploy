package com.lokips.android.store

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Settings > Media and data > "Auto-download in chats" (B8): the one rule the chat bubbles ask. */
class AutoDownloadTest {
    @Test fun allMeansAlwaysWifiMeansOnlyOnWifiNeverMeansNever() {
        for (kind in DownloadKind.entries) {
            assertTrue(shouldAutoDownload(kind, "all", onWifi = false))
            assertTrue(shouldAutoDownload(kind, "all", onWifi = true))
            assertFalse(shouldAutoDownload(kind, "wifi", onWifi = false))
            assertTrue(shouldAutoDownload(kind, "wifi", onWifi = true))
            assertFalse(shouldAutoDownload(kind, "never", onWifi = false))
            assertFalse(shouldAutoDownload(kind, "never", onWifi = true))
        }
    }

    @Test fun defaultsAreTheSchemasUntilTheRowIsChanged() {
        // Photos and voice notes come down; videos wait for Wi-Fi; files wait to be asked for.
        assertTrue(shouldAutoDownload(DownloadKind.Photos, null, onWifi = false))
        assertTrue(shouldAutoDownload(DownloadKind.Voice, null, onWifi = false))
        assertFalse(shouldAutoDownload(DownloadKind.Videos, null, onWifi = false))
        assertTrue(shouldAutoDownload(DownloadKind.Videos, null, onWifi = true))
        assertFalse(shouldAutoDownload(DownloadKind.Files, null, onWifi = true))
    }

    @Test fun anUnknownValueFallsBackToTheDefaultNotToYes() {
        assertFalse(shouldAutoDownload(DownloadKind.Files, "sometimes", onWifi = true))
        assertTrue(shouldAutoDownload(DownloadKind.Photos, "sometimes", onWifi = false))
    }

    @Test fun keysAndDefaultsMatchTheSchema() {
        assertEquals("media.download.photos", DownloadKind.Photos.key)
        assertEquals("media.download.voice", DownloadKind.Voice.key)
        assertEquals("media.download.videos", DownloadKind.Videos.key)
        assertEquals("media.download.files", DownloadKind.Files.key)
        assertEquals(listOf("all", "all", "wifi", "never"), DownloadKind.entries.map { it.default })
        // Every key is one Settings shows (SettingsBuild.DEVICE_KEYS), or the row would never appear.
        assertTrue(DownloadKind.entries.all { it.key in SettingsBuild.DEVICE_KEYS })
    }
}
