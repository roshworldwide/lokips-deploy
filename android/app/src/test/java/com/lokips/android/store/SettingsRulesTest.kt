package com.lokips.android.store

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * Item 1, Part E: which rows show, which options hide, and what search finds.
 * Runs against the real bundled schema with the server's real `supported` list
 * (`backend/src/lib/settings.ts`), because the failure worth catching is the
 * two drifting apart — a page that vanishes, or a row that shows and does nothing.
 */
@RunWith(RobolectricTestRunner::class)
class SettingsRulesTest {

    private val schema: SettingsSchema by lazy {
        SettingsSchemaSource(RuntimeEnvironment.getApplication()).schema
    }

    /** What `supportedList()` answers today: 29 keys and 19 features. */
    private val server = setOf(
        "security.login_alerts", "privacy.private_account", "privacy.search_engines",
        "drops.audience", "drops.replies", "drops.allow_reshare", "drops.show_ring",
        "messages.who", "messages.media_from_non_followers", "messages.read_receipts",
        "messages.typing_indicator", "mentions.who", "ai.train_on_public_posts",
        "notifications.pause", "notifications.paused_until",
        "notifications.push.likes", "notifications.push.replies", "notifications.push.mentions",
        "notifications.push.drop_replies", "notifications.push.follows",
        "notifications.push.follow_requests", "notifications.push.messages",
        "notifications.push.message_requests", "notifications.push.reactions",
        "notifications.push.events", "notifications.push.lokips",
        "a11y.captions", "checkup.completed_at", "checkup.card_dismissed",
        "account_status", "checkup", "data_export", "email_change", "follow_requests", "plan",
        "report_problem", "reports", "sessions", "two_step", "verification", "view_as",
        "lists.close_friends", "lists.drops_hidden", "lists.muted",
        "notifications.push", "notifications.email", "muted_words.v2", "interests.catalog",
    )

    private fun rules(
        supported: Set<String> = server,
        values: Map<String, JsonElement> = emptyMap(),
    ) = SettingsRules(schema, supported, valueOf = { values[it] })

    private fun visible(r: SettingsRules, id: String): Boolean {
        val row = schema.row(id)
        assertNotNull("no row $id in the schema", row)
        return r.rowVisible(row!!)
    }

    @Test
    fun `the profile card shows before the server has answered`() {
        // supported is empty until the first answer; the card is what the page can draw.
        assertTrue(visible(rules(emptySet()), "profile_card"))
        // Needs the server's `checkup`; nothing is supported yet.
        assertFalse(visible(rules(emptySet()), "go_checkup"))
    }

    @Test
    fun `a page with no row the server enforces is hidden, and so is the link to it`() {
        val r = rules()
        assertTrue(visible(r, "go_privacy"))
        assertTrue(visible(r, "go_notifications"))
        // `study` is held back server-side, so its page has nothing.
        assertFalse(r.pageVisible(schema.page("study")!!))
        assertTrue(r.sections(schema.page("notifications")!!).none { it.title == "Study mode" })
    }

    @Test
    fun `a screen this build does not draw never shows a row that opens it`() {
        val r = rules()
        // Licences, Storage and View profile as have pages now; Passkeys, Grievance Officer and Linked
        // sign-ins have pages too, but wait for the server to list them.
        assertTrue(visible(r, "go_licences"))
        assertTrue(visible(r, "go_storage"))
        assertTrue(visible(r, "view_as"))
        assertFalse(visible(r, "passkeys"))
        assertFalse(visible(r, "go_grievance"))
        assertFalse(visible(r, "identities"))
        val listed = rules(supported = server + setOf("passkeys", "grievance", "identities"))
        assertTrue(visible(listed, "passkeys"))
        assertTrue(visible(listed, "go_grievance"))
        assertTrue(visible(listed, "identities"))
        // Today's flows, the lists, the checkup and the two combined pages do show.
        assertTrue(visible(r, "password"))
        assertTrue(visible(r, "go_muted_words"))
        assertTrue(visible(r, "go_checkup"))
        assertTrue(visible(r, "close_friends"))
        assertTrue(visible(r, "two_step"))
        assertTrue(visible(r, "sessions"))
        assertTrue(visible(r, "plan"))
        assertTrue(visible(r, "data_export"))
        assertTrue(visible(r, "go_reports"))
        assertTrue(visible(r, "go_account_status"))
    }

    @Test
    fun `the email row opens the change flow, so the read-only one is gone`() {
        val r = rules()
        assertTrue(visible(r, "email"))
        assertFalse(visible(r, "email_info"))
        // Where the server does not offer it, today's read-only row comes back.
        val without = rules(supported = server - "email_change")
        assertFalse(visible(without, "email"))
        assertTrue(visible(without, "email_info"))
    }

    @Test
    fun `hosted pages are sections of their host and have no root link of their own`() {
        val r = rules()
        for (id in listOf("go_drops", "go_messages", "go_mentions", "go_blocked", "go_ai", "go_media", "go_display", "go_a11y")) {
            assertFalse("$id should be folded into its host", visible(r, id))
        }
        val titles = r.sections(schema.page("privacy")!!).map { it.title }
        assertEquals(listOf(null, "Drops", "Messages", "Mentions", "Blocked and muted", "AI and data"), titles)
        // Display and Accessibility ride along on Feed and interests.
        assertEquals(listOf(null, "Display", "Accessibility"), r.sections(schema.page("feed")!!).map { it.title })
    }

    @Test
    fun `a host is visible when only a hosted page has rows`() {
        // Nothing of Privacy's own is supported, but Drops is: the host still shows.
        val r = rules(supported = setOf("drops.audience", "lists.close_friends"))
        assertTrue(r.pageVisible(schema.page("privacy")!!))
        assertTrue(r.sections(schema.page("privacy")!!).any { it.title == "Drops" })
    }

    @Test
    fun `device rows show only when something applies them`() {
        val r = rules()
        assertTrue(visible(r, "display.theme"))
        // The four device keys DeviceSettings readers apply (B8)...
        assertTrue(visible(r, "media.autoplay"))
        assertTrue(visible(r, "media.data_saver"))
        assertTrue(visible(r, "media.upload_quality"))
        assertTrue(visible(r, "a11y.reduce_motion"))
        // ...and the four chat auto-download choices, which the message bubbles read (store/AutoDownload.kt).
        for (kind in listOf("photos", "voice", "videos", "files")) assertTrue(visible(r, "media.download.$kind"))
        assertTrue(r.sections(schema.page("feed")!!).any { it.title == "Media and data" })
    }

    @Test
    fun `an action row shows only when this build performs it`() {
        val r = rules()
        assertTrue(visible(r, "open_os_settings"))
        assertFalse(visible(r, "privacy.remove_past_locations"))
        assertFalse(visible(r, "ai.reset_not_interested"))
    }

    @Test
    fun `the checkup card goes once the checkup is done or dismissed`() {
        val none = rules(values = mapOf("checkup.completed_at" to JsonNull))
        assertTrue(visible(none, "checkup_card"))
        val done = rules(values = mapOf("checkup.completed_at" to JsonPrimitive("2026-10-31T10:00:00.000Z")))
        assertFalse(visible(done, "checkup_card"))
        val dismissed = rules(
            values = mapOf("checkup.completed_at" to JsonNull, "checkup.card_dismissed" to JsonPrimitive(true)),
        )
        assertFalse(visible(dismissed, "checkup_card"))
    }

    @Test
    fun `everyone is not offered to a private account`() {
        val row = schema.row("drops.audience")!!
        val public = rules(values = mapOf("privacy.private_account" to JsonPrimitive(false)))
        assertEquals(listOf("everyone", "followers", "close_friends"), public.visibleOptions(row).map { it.value })
        val private = rules(values = mapOf("privacy.private_account" to JsonPrimitive(true)))
        assertEquals(listOf("followers", "close_friends"), private.visibleOptions(row).map { it.value })
    }

    @Test
    fun `search engines is disabled while the account is private`() {
        val row = schema.row("privacy.search_engines")!!
        assertFalse(rules(values = mapOf("privacy.private_account" to JsonPrimitive(false))).isDisabled(row))
        assertTrue(rules(values = mapOf("privacy.private_account" to JsonPrimitive(true))).isDisabled(row))
    }

    @Test
    fun `every word typed must start a word, so read rec finds read receipts`() {
        val hits = rules().search("read rec")
        assertEquals("messages.read_receipts", hits.first().row.id)
    }

    @Test
    fun `a title that starts with the query outranks one that only mentions it`() {
        val ids = rules().search("message").map { it.row.id }
        assertTrue(ids.indexOf("messages.who") >= 0)
        // "Messages" the push toggle starts with the query too; a row that merely
        // mentions messages in its subtitle must come after every such title.
        val firstOther = ids.indexOfFirst { id ->
            !schema.row(id)!!.title.orEmpty().lowercase().startsWith("message")
        }
        val lastStarts = ids.indexOfLast { id -> schema.row(id)!!.title.orEmpty().lowercase().startsWith("message") }
        if (firstOther >= 0) assertTrue(lastStarts < firstOther)
    }

    @Test
    fun `search matches accents, case and punctuation`() {
        val r = rules()
        // As sets: the rank looks at the raw text typed, so only the hits are comparable.
        assertEquals(
            r.search("READ RECEIPTS").map { it.row.id }.toSet(),
            r.search("read-receipts").map { it.row.id }.toSet(),
        )
        assertTrue(r.search("réad").isNotEmpty())
    }

    @Test
    fun `a root link to a page is not listed beside that page's own rows`() {
        val ids = rules().search("drops").map { it.row.id }
        assertFalse("go_drops" in ids)
        assertTrue("drops.audience" in ids)
    }

    @Test
    fun `a result says where it lives`() {
        val r = rules()
        val readReceipts = r.search("read receipts").first { it.row.id == "messages.read_receipts" }
        assertEquals("Privacy › Messages", readReceipts.breadcrumb)
        // Messages is a section of Privacy now, so that is the page a result opens.
        assertEquals("privacy", readReceipts.pageId)
        val theme = r.search("theme").first { it.row.id == "display.theme" }
        assertEquals("Content and media › Feed and interests › Display", theme.breadcrumb)
        assertEquals("feed", theme.pageId)
        val help = r.search("help centre").first { it.row.id == "go_help" }
        assertEquals("root", help.pageId)
        assertEquals("Safety and support", help.breadcrumb)
    }

    @Test
    fun `search gives at most thirty results and none for a blank query`() {
        val r = rules()
        assertTrue(r.search("a").size <= 30)
        assertTrue(r.search("   ").isEmpty())
        assertTrue(r.search("zzzzqqq").isEmpty())
    }

    @Test
    fun `custom rows are not searchable`() {
        val ids = rules().search("privacy checkup").map { it.row.id }
        assertFalse("checkup_card" in ids)
        assertFalse("profile_card" in ids)
    }

    @Test
    fun `study mode shows once the server lists it, and its times only while the schedule is on`() {
        val study = server + setOf(
            "study", "study.schedule_on", "study.allow_close_friends", "study.manual_until",
            "study.skip_until", "study.days", "study.from", "study.to",
        )
        val listed = rules(supported = study)
        assertTrue(visible(listed, "study_status"))
        assertTrue(visible(listed, "study.schedule_on"))
        assertTrue(visible(listed, "study.allow_close_friends"))
        // "Use a schedule" is off by default, so the days and times stay out of its group.
        assertFalse(visible(listed, "study_schedule"))
        val scheduled = rules(supported = study, values = mapOf("study.schedule_on" to JsonPrimitive(true)))
        assertTrue(visible(scheduled, "study_schedule"))
        // It is a section of Notifications, with the schema's line under its title.
        val section = listed.sections(schema.page("notifications")!!).first { it.title == "Study mode" }
        assertEquals("Focus on classes and exams without notifications.", section.intro)
    }
}
