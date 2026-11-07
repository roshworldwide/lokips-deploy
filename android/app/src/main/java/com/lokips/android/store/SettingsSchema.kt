package com.lokips.android.store

import android.content.Context
import com.lokips.android.BuildConfig
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Settings v2's schema (handoff item 1, B2).
 *
 * `lokips-settings-schema.json` is the one source of truth for every page, row,
 * wording, default and search keyword — iOS, Android and lokips.com bundle the
 * **same file** and render from it. Nothing here may retype a title, a subtitle
 * or an option label into Kotlin: if a string is wrong, the schema is wrong, and
 * fixing it there fixes all three clients.
 *
 * Fields the app does not read (`note`, `existing`, `comment`) are for people
 * reading the schema, and are simply unknown keys here.
 *
 * **Which copy ships.** This is the file iOS bundles, not the one in the handoff
 * pack. They differ in exactly one row — `messages.who`, where the pack is
 * missing the `followers` option that `backend/src/lib/settings.ts` enforces.
 * With the pack's copy, an account whose messages are set to Followers would hit
 * [SettingsRow]'s unknown-value guard and the row would show *nothing*. The
 * pack's "use this file exactly" instruction is right in spirit — do not
 * regenerate it from the spec's tables, which omit the keywords — but its copy
 * is stale, and the backend is the authority.
 */
@Serializable
data class SettingsSchema(
    val version: Int = 0,
    val pages: List<SettingsPage> = emptyList(),
    val icons: Map<String, IconNames> = emptyMap(),
    val extraKeys: List<ExtraKey> = emptyList(),
) {
    /** Android reads [lucide]; the app's own icons are lucide-shaped already. */
    @Serializable
    data class IconNames(val sfSymbol: String = "", val lucide: String = "")

    /**
     * An account key with no row of its own — the study times, the checkup
     * state, the paused-until the server computes (C1.4).
     */
    @Serializable
    data class ExtraKey(
        val key: String,
        val type: String = "",
        val scope: String = "account",
        val requires: List<String> = emptyList(),
        @SerialName("default") val defaultValue: JsonElement? = null,
    )

    fun page(id: String): SettingsPage? = pages.firstOrNull { it.id == id }

    val allRows: List<SettingsRow> get() = pages.flatMap { page -> page.groups.flatMap { it.rows } }

    fun row(id: String): SettingsRow? = allRows.firstOrNull { it.id == id }

    /** The page a row lives on, for the search index's breadcrumb (B6). */
    fun pageIdOfRow(id: String): String? =
        pages.firstOrNull { page -> page.groups.any { group -> group.rows.any { it.id == id } } }?.id

    companion object {
        /** A schema with no pages: an empty Settings screen beats a launch crash. */
        val EMPTY = SettingsSchema()
    }
}

@Serializable
data class SettingsPage(
    val id: String,
    val title: String = "",
    val intro: String? = null,
    val platforms: List<String> = emptyList(),
    val groups: List<SettingsGroup> = emptyList(),
)

@Serializable
data class SettingsGroup(
    val id: String? = null,
    val header: String? = null,
    val footer: String? = null,
    val rows: List<SettingsRow> = emptyList(),
)

/**
 * One row. Every field is optional because the schema is sparse — a toggle has
 * no `options`, a link has no `key` — and because a server or a newer schema
 * must never cost this build the whole page.
 *
 * Unknown *values* are the real risk, not unknown keys, so [kind] is derived
 * from a plain `String` and comes back null for a type this build cannot draw.
 * The renderer skips such a row. Same discipline as `decodeStickers`.
 */
@Serializable
data class SettingsRow(
    val type: String = "",
    val id: String = "",
    val title: String? = null,
    val subtitle: String? = null,
    val key: String? = null,
    val icon: String? = null,
    val platforms: List<String> = emptyList(),
    val keywords: List<String> = emptyList(),
    val requires: List<String> = emptyList(),
    /** The opposite of `requires`: show this row only *while* these are absent. */
    val unlessSupported: List<String>? = null,
    /** "account" (the server holds it) or "device" (this phone does). */
    val scope: String? = null,
    @SerialName("default") val defaultValue: JsonElement? = null,
    val options: List<Option>? = null,
    val choiceFooter: String? = null,
    /** "page:…", "screen:…" or "url:…". */
    val to: String? = null,
    val external: Boolean? = null,
    /** Which of A2.3's sources fills the value on the right. */
    val value: String? = null,
    val action: String? = null,
    /** "destructive" paints an action or link row red. */
    val style: String? = null,
    val confirm: Confirm? = null,
    /** A custom row (A6) — which component draws it. */
    val component: String? = null,
    /** A custom row that owns several keys, so the store knows about them. */
    val keys: List<String>? = null,
    val disabledWhen: Map<String, JsonElement>? = null,
) {
    @Serializable
    data class Option(
        val value: String = "",
        val label: String = "",
        val detail: String? = null,
        /** Hide this option while these key/value pairs hold (B4). */
        val hiddenWhen: Map<String, JsonElement>? = null,
    )

    @Serializable
    data class Confirm(
        val title: String = "",
        val message: String = "",
        val button: String = "",
        val destructive: Boolean = false,
    )

    enum class Kind { TOGGLE, CHOICE, LINK, ACTION, INFO, CUSTOM }

    /** Null for a type this build cannot draw — the renderer skips the row. */
    val kind: Kind?
        get() = when (type) {
            "toggle" -> Kind.TOGGLE
            "choice" -> Kind.CHOICE
            "link" -> Kind.LINK
            "action" -> Kind.ACTION
            "info" -> Kind.INFO
            "custom" -> Kind.CUSTOM
            else -> null
        }

    val isDevice: Boolean get() = scope == "device"
    val isDestructive: Boolean get() = style == "destructive"

    /** The page a `page:` link opens, or null for anything else. */
    val linkedPageId: String? get() = to?.takeIf { it.startsWith("page:") }?.removePrefix("page:")

    /** The screen a `screen:` link opens, or null. */
    val linkedScreen: String? get() = to?.takeIf { it.startsWith("screen:") }?.removePrefix("screen:")

    /** The named URL a `url:` link opens, or null. */
    val linkedUrlName: String? get() = to?.takeIf { it.startsWith("url:") }?.removePrefix("url:")
}

// ── JsonElement conveniences ────────────────────────────────────────────────
// The schema and the server both speak loose JSON, and `JsonElement` already is
// the sum type iOS had to hand-roll. These are the only readers of it.

internal val JsonElement?.boolOrNull: Boolean? get() = (this as? JsonPrimitive)?.booleanOrNull
internal val JsonElement?.stringOrNull: String?
    get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
/**
 * Named `intValueOrNull`, not `intOrNull`: kotlinx already defines
 * `JsonPrimitive.intOrNull`, and since `JsonPrimitive` is a `JsonElement` the
 * same name here would resolve to itself inside its own body.
 */
internal val JsonElement?.intValueOrNull: Int? get() = (this as? JsonPrimitive)?.intOrNull
internal val JsonElement?.isJsonNull: Boolean get() = this == null || this is JsonNull

/**
 * Loads the bundled schema once per process.
 *
 * `schema` is `by lazy` **and nothing in a constructor touches it**, which is
 * load-bearing: `RootViewModel` injects [SettingsStore] so the settings
 * CompositionLocal can be provided above the NavHost, so Hilt builds the store
 * at launch. Parsing 87 KB there would happen on every cold start even with
 * `settings_v2` off — which B10 forbids. A release build that somehow lost the
 * asset degrades to [SettingsSchema.EMPTY] rather than crashing on launch; a
 * debug build fails loudly, where the schema test catches it first anyway.
 */
@Singleton
class SettingsSchemaSource @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    val schema: SettingsSchema by lazy {
        runCatching {
            val text = context.assets.open(ASSET).bufferedReader().use { it.readText() }
            SCHEMA_JSON.decodeFromString<SettingsSchema>(text)
        }.getOrElse {
            if (BuildConfig.DEBUG) error("$ASSET is missing or invalid: $it") else SettingsSchema.EMPTY
        }
    }

    companion object {
        const val ASSET = "lokips-settings-schema.json"

        /**
         * Its own codec, not the app's injected one: the setting *keys* contain
         * dots and must survive verbatim, and the schema must decode the same
         * way whatever the shared Json is configured to do later.
         */
        private val SCHEMA_JSON = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
            isLenient = true
        }
    }
}
