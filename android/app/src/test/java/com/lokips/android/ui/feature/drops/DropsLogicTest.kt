package com.lokips.android.ui.feature.drops

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Drops rules that live in plain functions: event search, locked copy, sticker JSON, the sticker pack. */
class DropsLogicTest {
    private fun event(name: String, location: String) =
        DropEvent(name, name, null, location, 24, 0L, "owner", emptyList(), unseen = false)

    private val events = listOf(event("MumbaiVSRcb", "Wankhede, Mumbai"), event("Filter Coffee Club", "Matunga, Mumbai"))

    @Test fun `every word must match the name or place`() {
        assertTrue(events[0].matches("wankhede rcb"))
        assertFalse(events[0].matches("wankhede pune"))
        assertTrue(events[1].matches("  "))
    }

    @Test fun `suggestions are distinct names and places, six at most`() {
        assertEquals(listOf("MumbaiVSRcb", "Wankhede, Mumbai", "Matunga, Mumbai"), eventSuggestions(events, "MUMB"))
        assertEquals(listOf("Filter Coffee Club"), eventSuggestions(events, "coffee"))
        // Two events at one place suggest it once.
        assertEquals(listOf("Wankhede, Mumbai"), eventSuggestions(events + event("Night Match", "Wankhede, Mumbai"), "wankhede"))
        assertEquals(emptyList<String>(), eventSuggestions(events, " "))
    }

    @Test fun `the results line keeps its plural`() {
        assertEquals("1 results for “rcb”", dropsResultsLabel(1, "rcb"))
        assertEquals("3 results for “x”", dropsResultsLabel(3, "x"))
    }

    @Test fun `ago reads like the prototype`() {
        assertEquals("Just now", formatAgo(0, 59_000))
        assertEquals("1 minute ago", formatAgo(0, 60_000))
        assertEquals("2 hours ago", formatAgo(0, 2 * 3_600_000L))
        assertEquals("1 day ago", formatAgo(0, 25 * 3_600_000L))
    }

    @Test fun `stickers survive the trip, and an unknown one is skipped`() {
        val stickers = listOf(
            TextSticker(id = "t", text = "hi", font = StoryFont.SIGNATURE, ground = TextGround.INK, motion = TextMotion.POP),
            HashtagSticker(id = "h", x = 30f, y = 70f, scale = 1.4f, rotation = -12f, tag = "mumbai"),
            ImageSticker(id = "g", src = DROP_ART.first().id),
        )
        val json = encodeStickers(stickers)
        assertTrue(json.contains("\"type\":\"text\"") && json.contains("\"font\":\"signature\""))
        assertEquals(stickers, decodeStickers(Json.parseToJsonElement(json).jsonArray))

        val withUnknown = json.dropLast(1) + ",{\"type\":\"sparkles\",\"id\":\"z\",\"x\":1,\"y\":1,\"scale\":1,\"rotation\":0}]"
        assertEquals(stickers, decodeStickers(Json.parseToJsonElement(withUnknown).jsonArray))
    }

    @Test fun `every pack sticker has its bundled file and an id the server takes`() {
        // Unit tests run from the module directory, so the assets are on disk here.
        val missing = DROP_ART.map { it.id }.filterNot { java.io.File("src/main/assets/drops/stickers/$it.webp").isFile }
        assertEquals(emptyList<String>(), missing)
        assertTrue(DROP_ART.all { Regex("^[a-z0-9_]{1,40}$").matches(it.id) }) // backend `image` sticker: src
        assertEquals(DROP_ART.size, DROP_ART.map { it.id }.toSet().size)
    }
}
