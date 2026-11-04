package com.lokips.android.store

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * Item 1, Part E. Checks the **real bundled asset**, not a fixture — the schema
 * is a contract shared with iOS and lokips.com, and the failures worth catching
 * are the ones where it and this build drift apart.
 */
@RunWith(RobolectricTestRunner::class)
class SettingsSchemaTest {

    private val schema: SettingsSchema by lazy {
        SettingsSchemaSource(RuntimeEnvironment.getApplication()).schema
    }

    @Test
    fun `the bundled asset decodes`() {
        assertEquals(1, schema.version)
        assertEquals(15, schema.pages.size)
        assertEquals(114, schema.allRows.size)
    }

    @Test
    fun `every page link resolves to a page that exists`() {
        val ids = schema.pages.map { it.id }.toSet()
        val broken = schema.allRows.mapNotNull { it.linkedPageId }.filterNot { it in ids }
        assertTrue("links to pages that do not exist: $broken", broken.isEmpty())
    }

    @Test
    fun `every icon name is in the icon table`() {
        val unknown = schema.allRows.mapNotNull { it.icon }.distinct().filterNot { it in schema.icons }
        assertTrue("icons missing from the table: $unknown", unknown.isEmpty())
    }

    @Test
    fun `every row type is one this build draws`() {
        val unknown = schema.allRows.filter { it.kind == null }.map { "${it.id}=${it.type}" }
        assertTrue("row types this build cannot draw: $unknown", unknown.isEmpty())
    }

    @Test
    fun `every link target has a known prefix`() {
        val bad = schema.allRows
            .mapNotNull { row -> row.to?.let { row.id to it } }
            .filterNot { (_, to) -> to.startsWith("page:") || to.startsWith("screen:") || to.startsWith("url:") }
        assertTrue("unroutable targets: $bad", bad.isEmpty())
    }

    @Test
    fun `every choice default is one of that row's own options`() {
        // The failure this guards is subtle: a default outside the options list
        // makes `currentOption` fall through, and the row reads as the first
        // option rather than the one the server will actually apply.
        val broken = schema.allRows
            .filter { it.kind == SettingsRow.Kind.CHOICE }
            .mapNotNull { row ->
                val default = row.defaultValue.stringOrNull ?: return@mapNotNull null
                val values = row.options.orEmpty().map { it.value }
                if (default in values) null else "${row.id}: default=$default not in $values"
            }
        assertTrue(broken.joinToString("\n"), broken.isEmpty())
    }

    @Test
    fun `messages who offers all four values the backend enforces`() {
        // The one row where the handoff pack's copy of the schema is stale. If
        // this fails, the wrong file was bundled: the pack's copy omits
        // `followers`, which the server does apply, so an account set to
        // Followers would show no value at all.
        val row = schema.row("messages.who")
        assertNotNull(row)
        assertEquals(
            listOf("everyone", "following", "followers", "no_one"),
            row!!.options.orEmpty().map { it.value },
        )
    }

    @Test
    fun `android rows carry the android platform`() {
        // A row marked web-only would silently never render; this makes the
        // count explicit instead.
        val androidRows = schema.allRows.count { "android" in it.platforms }
        assertTrue("expected most rows on android, got $androidRows", androidRows > 100)
    }

    @Test
    fun `device rows are the ones this phone owns`() {
        // B3's split. If the server starts holding one of these, its row must
        // move to `account` in the schema, not be special-cased here.
        val device = schema.allRows.filter { it.isDevice }.mapNotNull { it.key }.sorted()
        assertEquals(
            listOf(
                "a11y.reduce_motion",
                "display.theme",
                "media.autoplay",
                "media.data_saver",
                "media.download.files",
                "media.download.photos",
                "media.download.videos",
                "media.download.voice",
                "media.upload_quality",
            ),
            device,
        )
    }

    @Test
    fun `extra keys are keys with no row`() {
        val rowKeys = schema.allRows.mapNotNull { it.key }.toSet()
        val clashing = schema.extraKeys.map { it.key }.filter { it in rowKeys }
        assertTrue("extraKeys that also have a row: $clashing", clashing.isEmpty())
    }

    // ── Degradation: the contract that keeps a newer schema from breaking us ──

    @Test
    fun `an unknown row type decodes and is skipped, not thrown`() {
        val row = decodeRow("""{"type":"hologram","id":"x","platforms":["android"]}""")
        assertNull(row.kind)
        assertEquals("x", row.id)
    }

    @Test
    fun `unknown keys and an unknown icon survive`() {
        val row = decodeRow(
            """{"type":"toggle","id":"x","icon":"teleporter","somethingNew":{"a":1},"platforms":["android"]}""",
        )
        assertEquals(SettingsRow.Kind.TOGGLE, row.kind)
        // The icon name decodes; resolving it is the renderer's problem and it
        // falls back to no icon.
        assertEquals("teleporter", row.icon)
    }

    @Test
    fun `default is read from the json key named default`() {
        // `default` is a Kotlin soft keyword and had to be renamed in the data
        // class; this pins that @SerialName survived.
        val row = decodeRow("""{"type":"toggle","id":"x","default":true}""")
        assertEquals(true, row.defaultValue.boolOrNull)
    }

    @Test
    fun `disabledWhen and hiddenWhen keep their dotted keys`() {
        val row = decodeRow(
            """{"type":"toggle","id":"x","disabledWhen":{"privacy.private_account":true}}""",
        )
        assertEquals(JsonPrimitive(true), row.disabledWhen?.get("privacy.private_account"))
    }

    @Test
    fun `an empty schema is a valid schema`() {
        assertEquals(0, SettingsSchema.EMPTY.pages.size)
        assertNull(SettingsSchema.EMPTY.page("root"))
    }

    private fun decodeRow(json: String): SettingsRow =
        Json { ignoreUnknownKeys = true; explicitNulls = false; isLenient = true }
            .decodeFromString(json)
}
