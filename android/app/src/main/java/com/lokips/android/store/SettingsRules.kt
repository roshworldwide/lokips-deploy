package com.lokips.android.store

import kotlinx.serialization.json.JsonElement
import java.text.Normalizer

/**
 * What this build can actually draw and apply (handoff item 1, A1.3: "a switch
 * is a promise"). The schema describes the whole design and the server lists
 * what it enforces, but a row that goes nowhere, or a device switch nothing
 * reads, would be a lie on screen — so a row also has to clear these lists.
 *
 * Growing the build means growing one of these sets, in the same change as the
 * screen or the apply point it vouches for.
 */
object SettingsBuild {
    /**
     * `screen:` targets that open something. The settings page draws them itself
     * (lists, the checkup, the two combined hubs), hands them to the Help screen
     * (`contact_support`, `report_problem`), or opens a dialog (the account flows).
     */
    val SCREENS = setOf(
        // Account flows: a dialog or a short page, inside Settings.
        "edit_display_name", "phone", "change_password", "deactivate", "delete",
        "list_blocked", "list_muted", "muted_words", "interests",
        "list_close_friends", "list_drops_hidden", "checkup",
        // Security and data (one page): email, two-step, sessions, linked sign-ins, download your data.
        "change_email", "two_step", "sessions", "identities", "data_export",
        // Plan and status (one page): plan, verification, account status, your reports.
        "plan", "verification", "account_status", "reports",
        // Help & support (one screen).
        "contact_support", "report_problem",
        // Own pages (SettingsV2Extras.kt). Passkeys, Grievance Officer and Linked sign-ins still
        // need the server to list them.
        "storage", "licences", "view_as", "grievance", "passkeys",
    )

    /**
     * Pages shown as sections of another page, so Settings is a few screens
     * rather than a tree of them (the design had a page each). Key = the schema
     * page, value = its host. On the host a hosted page's rows sit under its own
     * title, and the root list drops the link to it.
     */
    val MERGED = mapOf(
        "drops" to "privacy",
        "messages" to "privacy",
        "mentions" to "privacy",
        "posts" to "privacy",
        "blocked" to "privacy",
        "ai_data" to "privacy",
        "study" to "notifications",
        "media" to "feed",
        "display" to "feed",
        "accessibility" to "feed",
    )

    /** Custom rows (A6) with a composable (`SettingsV2Rows.kt`, `SettingsV2Study.kt`). */
    val COMPONENTS = setOf("profile_card", "checkup_card", "study_status", "study_schedule")

    /** Action rows that do something. */
    val ACTIONS = setOf("open_os_notification_settings")

    /**
     * Device-only keys something reads: the theme (`ThemeMode`) and the four
     * `DeviceSettings` keys the players, the image loader, the uploads and the
     * animations read (B8), and `media.download.*`, which the chat bubbles read through
     * `DeviceSettings.autoDownload` (`store/AutoDownload.kt`).
     */
    val DEVICE_KEYS = setOf(
        "display.theme", "media.autoplay", "media.data_saver", "media.upload_quality", "a11y.reduce_motion",
        "media.download.photos", "media.download.voice", "media.download.videos", "media.download.files",
    )
}

/**
 * Visibility, disabled rules and search for the settings pages (B4, B6, A4).
 * Pure: it reads the schema, the server's `supported` list and a value lookup,
 * so every rule here is unit-testable without a device.
 */
class SettingsRules(
    val schema: SettingsSchema,
    private val supported: Set<String>,
    private val valueOf: (String) -> JsonElement?,
    private val platform: String = "android",
    private val screens: Set<String> = SettingsBuild.SCREENS,
    private val merged: Map<String, String> = SettingsBuild.MERGED,
) {
    /** Whether the server enforces [name] (a key or a feature such as `two_step`). */
    fun supports(name: String): Boolean = name in supported

    fun rowVisible(row: SettingsRow): Boolean =
        platform in row.platforms &&
            row.requires.all { it in supported } &&
            row.unlessSupported.orEmpty().none { it in supported } &&
            drawable(row) &&
            targetVisible(row) &&
            stateVisible(row)

    fun visibleRows(group: SettingsGroup): List<SettingsRow> = group.rows.filter { rowVisible(it) }

    private fun hasVisibleRow(page: SettingsPage): Boolean =
        platform in page.platforms && page.groups.any { visibleRows(it).isNotEmpty() }

    /** A page with no visible row — its own or a hosted page's — is hidden, and so is every link to it (A1.6). */
    fun pageVisible(page: SettingsPage): Boolean =
        hasVisibleRow(page) ||
            merged.any { (child, host) -> host == page.id && schema.page(child)?.let { hasVisibleRow(it) } == true }

    /**
     * One run of groups on a page: the page's own (no title), then each hosted page under its
     * title, with the line the schema puts under that page's title ([intro]: Study mode's
     * "Focus on classes and exams without notifications.").
     */
    class Section(val title: String?, val groups: List<SettingsGroup>, val intro: String? = null)

    fun sections(page: SettingsPage): List<Section> {
        val out = mutableListOf<Section>()
        val own = page.groups.filter { visibleRows(it).isNotEmpty() }
        if (own.isNotEmpty()) out += Section(null, own)
        for ((childId, hostId) in merged) {
            if (hostId != page.id) continue
            val child = schema.page(childId) ?: continue
            if (platform !in child.platforms) continue
            val groups = child.groups.filter { visibleRows(it).isNotEmpty() }
            if (groups.isNotEmpty()) out += Section(child.title, groups, child.intro)
        }
        return out
    }

    private fun drawable(row: SettingsRow): Boolean = when (row.kind) {
        null -> false
        SettingsRow.Kind.CUSTOM -> row.component in SettingsBuild.COMPONENTS
        SettingsRow.Kind.ACTION -> row.action in SettingsBuild.ACTIONS
        SettingsRow.Kind.TOGGLE, SettingsRow.Kind.CHOICE -> !row.isDevice || row.key in SettingsBuild.DEVICE_KEYS
        else -> true
    }

    private fun targetVisible(row: SettingsRow): Boolean {
        row.linkedPageId?.let { id ->
            // A hosted page has no screen of its own: its rows are on the host.
            if (id in merged) return false
            return schema.page(id)?.let { pageVisible(it) } == true
        }
        row.linkedScreen?.let { return it in screens }
        return true
    }

    /**
     * The checkup card goes away once it is done or dismissed (A3.3); the study
     * times show only while "Use a schedule" is on (A5.11), so there is no empty
     * row or stray divider.
     */
    private fun stateVisible(row: SettingsRow): Boolean = when (row.component) {
        "checkup_card" ->
            valueOf("checkup.completed_at").isJsonNull && valueOf("checkup.card_dismissed").boolOrNull != true
        "study_schedule" -> valueOf("study.schedule_on").boolOrNull == true
        else -> true
    }

    /** True when every key in [condition] currently holds the given value. */
    fun matches(condition: Map<String, JsonElement>?): Boolean =
        condition != null && condition.all { (key, expected) -> valueOf(key) == expected }

    fun isDisabled(row: SettingsRow): Boolean = matches(row.disabledWhen)

    fun visibleOptions(row: SettingsRow): List<SettingsRow.Option> =
        row.options.orEmpty().filterNot { matches(it.hiddenWhen) }

    // ── Search (A4, B6) ─────────────────────────────────────────────────────

    class Entry(
        val row: SettingsRow,
        /** The page the row is drawn on: a hosted page's rows belong to its host. */
        val pageId: String,
        /** "Privacy › Drops" for a hosted row, the group header for a root row. */
        val breadcrumb: String,
        internal val fieldWords: List<String>,
    )

    /**
     * Every visible row on every visible page except custom rows, and except a
     * root row that only opens a page whose own rows are already indexed, so
     * "Privacy" is not listed twice.
     */
    fun entries(): List<Entry> {
        val out = mutableListOf<Entry>()
        for (page in schema.pages) {
            if (!pageVisible(page)) continue
            val hostId = merged[page.id] ?: page.id
            val host = schema.page(hostId) ?: page
            for (group in page.groups) {
                for (row in visibleRows(group)) {
                    val title = row.title ?: continue
                    if (row.kind == SettingsRow.Kind.CUSTOM) continue
                    if (page.id == "root" && row.linkedPageId != null) continue
                    val crumb = if (page.id == "root") {
                        group.header.orEmpty()
                    } else {
                        // "Privacy › Drops", "Content and media › Feed and interests › Display" — the
                        // root group's name is dropped when it is just the host's own.
                        listOfNotNull(
                            rootHeaderFor(hostId)?.takeIf { it != host.title },
                            host.title,
                            page.title.takeIf { hostId != page.id },
                        ).joinToString(" › ")
                    }
                    val fields = listOfNotNull(title, row.subtitle, page.title, group.header) +
                        row.keywords + row.options.orEmpty().map { it.label }
                    out += Entry(row, hostId, crumb, fields.flatMap { words(it) })
                }
            }
        }
        return out
    }

    private fun rootHeaderFor(pageId: String): String? =
        schema.page("root")?.groups?.firstOrNull { g -> g.rows.any { it.linkedPageId == pageId } }?.header

    /**
     * Every word typed must start a word in one of an entry's fields, so
     * "read rec" finds Read receipts. Ranked: title starts with the query, title
     * contains it, a keyword contains it, the rest. At most 30 (A4).
     */
    fun search(query: String): List<Entry> {
        val typed = words(query)
        if (typed.isEmpty()) return emptyList()
        val q = fold(query.trim())
        fun rank(e: Entry): Int {
            val title = fold(e.row.title.orEmpty())
            return when {
                title.startsWith(q) -> 0
                title.contains(q) -> 1
                e.row.keywords.any { fold(it).contains(q) } -> 2
                else -> 3
            }
        }
        return entries()
            .filter { e -> typed.all { w -> e.fieldWords.any { it.startsWith(w) } } }
            .sortedBy { rank(it) }
            .take(30)
    }

    companion object {
        private val MARKS = Regex("\\p{M}+")
        private val NOT_WORD = Regex("[^\\p{L}\\p{N}]+")

        /** Case and accent insensitive. */
        internal fun fold(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFD).replace(MARKS, "").lowercase()

        /** Split on spaces and punctuation, so "two-step" and "wi-fi" match. */
        internal fun words(s: String): List<String> = fold(s).split(NOT_WORD).filter { it.isNotEmpty() }
    }
}
