package com.lokips.android.store

import android.content.Context
import android.text.format.DateFormat
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.lokips.android.BuildConfig
import com.lokips.android.core.analytics.Analytics
import com.lokips.android.core.di.ApplicationScope
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.SettingsAnswerDto
import com.lokips.android.data.model.SettingsSummariesDto
import com.lokips.android.data.model.User
import com.lokips.android.data.model.identityProviders
import com.lokips.android.data.repository.SettingsRepository
import com.lokips.android.ui.theme.ThemeMode
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Date
import java.util.TimeZone
import javax.inject.Inject
import javax.inject.Singleton

/** What survives a restart: the last answer, so the page paints before the network does (A3.4). */
@Serializable
internal data class CachedSettings(
    val values: Map<String, JsonElement> = emptyMap(),
    val supported: List<String> = emptyList(),
)

/**
 * Settings v2's state (handoff item 1, B3): the server's `values`, `supported`
 * and `summaries`, plus the one device key this build applies.
 *
 * **One store, reachable from every settings page.** The iOS build crashed on
 * every row tap because its store was handed to the first page and not the ones
 * it opens (START_HERE §4.1). Here all pages live under one route and read this
 * singleton through one view-model, so there is no page that can miss it.
 *
 * Nothing in the constructor touches the schema or the network, so a cold start
 * pays nothing for it (see [SettingsSchemaSource]).
 *
 * Every mutation runs on Main. Saves are optimistic: the value changes at once,
 * and a refusal puts the old one back with "Couldn't save. Try again." (A1.5).
 * A save in flight is remembered by key, so a server answer that crosses it
 * never wipes it and only the newest save of a key can roll back.
 */
@Singleton
class SettingsStore @Inject constructor(
    @ApplicationContext private val context: Context,
    private val repo: SettingsRepository,
    private val source: SettingsSchemaSource,
    private val sessionManager: SessionManager,
    @ApplicationScope private val scope: CoroutineScope,
) {
    enum class Load { IDLE, LOADING, LOADED, FAILED }

    var values by mutableStateOf<Map<String, JsonElement>>(emptyMap())
        private set
    var supported by mutableStateOf<Set<String>>(emptySet())
        private set
    var summaries by mutableStateOf(SettingsSummariesDto())
        private set
    var loadState by mutableStateOf(Load.IDLE)
        private set

    /** The last call failed for want of a network: account settings can't be changed until one succeeds. */
    var offline by mutableStateOf(false)
        private set
    var notice by mutableStateOf<String?>(null)
        private set

    /** The server has no settings endpoint yet (404 / 501): the screen hands over to today's. */
    var fallback by mutableStateOf(false)
        private set

    /** "This device" size for the Storage row (A2.3), measured off the main thread by [load]; null until known. */
    var storageText by mutableStateOf<String?>(null)
        private set

    /** Where a change is made from, for the `setting_changed` event (D1): "page", or "checkup" inside the Privacy Checkup. */
    var origin: String = "page"

    private class Pending(val value: JsonElement, val seq: Int)

    private val pending = mutableMapOf<String, Pending>()
    private var seq = 0
    private var cachedFor: String? = null
    private val cachePrefs = context.getSharedPreferences("lokips_settings_cache", Context.MODE_PRIVATE)

    init {
        // Sign-out and account switches drop the values and the on-disk cache (B10).
        scope.clearOnAccountChange(sessionManager) { scope.launch(Dispatchers.Main.immediate) { reset() } }
    }

    val schema: SettingsSchema get() = source.schema

    val rules: SettingsRules get() = SettingsRules(schema, supported, valueOf = { value(it) })

    private class KeyInfo(val device: Boolean, val default: JsonElement?, val extra: Boolean = false)

    private val keys: Map<String, KeyInfo> by lazy {
        val out = mutableMapOf<String, KeyInfo>()
        schema.extraKeys.forEach { out[it.key] = KeyInfo(false, it.defaultValue, extra = true) }
        schema.allRows.forEach { row ->
            val key = row.key ?: return@forEach
            if (row.kind == SettingsRow.Kind.TOGGLE || row.kind == SettingsRow.Kind.CHOICE) {
                out[key] = KeyInfo(row.isDevice, row.defaultValue)
            }
        }
        out
    }

    /** A device key from this phone, an account key from the server, the schema's default otherwise. */
    fun value(key: String): JsonElement? {
        if (key == THEME) {
            return JsonPrimitive(
                when (ThemeMode.dark) {
                    null -> "system"
                    true -> "dark"
                    false -> "light"
                },
            )
        }
        val info = keys[key]
        if (info?.device == true) {
            // A device key lives on this phone (B3); its schema default is the fallback.
            val default = info.default
            return if (default is JsonPrimitive && default.booleanOrNull != null) {
                JsonPrimitive(DeviceSettings.bool(context, key, default.booleanOrNull == true))
            } else {
                JsonPrimitive(DeviceSettings.string(context, key, default.stringOrNull.orEmpty()))
            }
        }
        return values[key] ?: info?.default
    }

    fun bool(key: String): Boolean = value(key).boolOrNull == true

    fun str(key: String): String? = value(key).stringOrNull

    /** Account keys need the network; device keys never do. */
    fun canEdit(key: String?): Boolean = key == null || keys[key]?.device == true || !offline

    // ── Loading ─────────────────────────────────────────────────────────────

    /** Fetches the document. Called whenever Settings opens; the cache paints first. */
    fun load() {
        val account = sessionManager.user?.id ?: return
        scope.launch(Dispatchers.Main.immediate) {
            if (cachedFor != account) restoreCache(account)
            loadState = if (values.isEmpty()) Load.LOADING else Load.LOADED
            try {
                launch(Dispatchers.IO) { measureStorage() }
                val answer = repo.settings()
                if (sessionManager.user?.id != account) return@launch
                adopt(account, answer)
                offline = false
                loadState = Load.LOADED
                val zone = TimeZone.getDefault().id
                if (zone != answer.timeZone) {
                    // The server needs the phone's zone for "Until 8:00 tomorrow" (C1.1).
                    runCatching { repo.patch(emptyMap(), zone) }.getOrNull()?.let { adopt(account, it) }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (e is ApiError.NotFound || (e is ApiError.Server && e.statusCode == 501)) {
                    fallbackForSession = true
                    fallback = true
                    Analytics.track("settings_v2_fallback", "status" to if (e is ApiError.NotFound) 404 else 501)
                }
                offline = e is ApiError.Network
                loadState = if (values.isEmpty()) Load.FAILED else Load.LOADED
            }
        }
    }

    // ── Saving ──────────────────────────────────────────────────────────────

    /** Saves at once. An account key goes back to its old value if the server refuses (A1.5). */
    fun set(key: String, next: JsonElement) {
        val info = keys[key] ?: return
        if (info.device) {
            when {
                key == THEME -> applyTheme(next.stringOrNull)
                next is JsonPrimitive && next.booleanOrNull != null ->
                    DeviceSettings.putBool(context, key, next.booleanOrNull == true)
                else -> DeviceSettings.putString(context, key, next.stringOrNull.orEmpty())
            }
            trackChange(key, next, info, device = true)
            return
        }
        val account = sessionManager.user?.id ?: return
        scope.launch(Dispatchers.Main.immediate) {
            val old = values[key]
            val mine = ++seq
            pending[key] = Pending(next, mine)
            values = values + (key to next)
            if (key == CAPTIONS) DeviceSettings.mirrorCaptions(context, next.boolOrNull == true)
            trackChange(key, next, info, device = false)
            try {
                val answer = repo.patch(mapOf(key to next))
                if (pending[key]?.seq == mine) pending.remove(key)
                if (sessionManager.user?.id == account) adopt(account, answer)
                offline = false
                // `private_account` and `messages.who` live in `users` columns the
                // session's own copy of the user also reads (backend todo 6).
                if (key in USER_COLUMN_KEYS) sessionManager.refreshMe(silently = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (pending[key]?.seq == mine) {
                    pending.remove(key)
                    values = if (old == null) values - key else values + (key to old)
                    if (key == CAPTIONS) DeviceSettings.mirrorCaptions(context, (old ?: info.default).boolOrNull != false)
                    Analytics.track("setting_save_failed", "key" to key, "error" to errorKind(e))
                    showNotice("Couldn't save. Try again.")
                }
                if (e is ApiError.Network) offline = true
            }
        }
    }

    /**
     * D1 `setting_changed`. The value goes up only for switches and choices, which are never
     * free text; the keys that hold times and day lists send the key alone.
     */
    private fun trackChange(key: String, next: JsonElement, info: KeyInfo, device: Boolean) {
        val value = if (info.extra) null else (next as? JsonPrimitive)?.contentOrNull
        Analytics.track(
            "setting_changed",
            "key" to key,
            "value" to value,
            "from" to origin,
            "scope" to if (device) "device" else "account",
        )
    }

    private fun errorKind(e: Throwable): String = when (e) {
        is ApiError.Network -> "network"
        is ApiError.Server -> "server"
        else -> "refused"
    }

    /** Sizes the caches off the main thread, so the Storage row has its value by the time it is looked at. */
    private suspend fun measureStorage() {
        val text = DeviceStorage.format(DeviceStorage.sizes(context).total)
        withContext(Dispatchers.Main) { storageText = text }
    }

    /** Called by the Storage page after "Clear cache". */
    fun storageChanged() {
        scope.launch(Dispatchers.IO) { measureStorage() }
    }

    fun showNotice(text: String) {
        notice = text
        scope.launch(Dispatchers.Main) {
            delay(3_000)
            if (notice == text) notice = null
        }
    }

    private fun applyTheme(choice: String?) = when (choice) {
        "light" -> ThemeMode.set(context, false)
        "dark" -> ThemeMode.set(context, true)
        else -> ThemeMode.clear(context)
    }

    // ── Values shown on the right of a row (A2.3) ───────────────────────────

    /** The label of [key]'s current option, for a choice row or the Display link. */
    fun optionLabel(key: String): String? {
        val row = schema.allRows.firstOrNull { it.key == key && it.kind == SettingsRow.Kind.CHOICE } ?: return null
        val current = str(key) ?: row.defaultValue.stringOrNull
        return row.options.orEmpty().firstOrNull { it.value == current }?.label
    }

    fun valueText(src: String, user: User?): String? = when (src) {
        "me.handle" -> user?.username?.let { "@$it" }
        "me.name" -> user?.name
        "me.email" -> user?.email?.takeIf { it.isNotBlank() }
        "me.phone" -> user?.phone?.takeIf { it.isNotBlank() } ?: "Not set"
        "two_step.state" -> if (summaries.twoStep == "on") "On" else "Off"
        "passkeys.count" -> count(summaries.passkeys)
        "sessions.count" -> summaries.sessions.toString()
        "identities.summary" ->
            summaries.identityProviders().joinToString(", ") { name -> name.replaceFirstChar { it.uppercase() } }.ifEmpty { "None" }
        "study.summary" -> studySummary()
        "plan.name" -> when (summaries.plan) {
            "portfolio" -> "Portfolio"
            "bureaucrat" -> "Bureaucrat"
            else -> "Basic"
        }
        "verification.state" -> when (summaries.verification) {
            "verified" -> "Verified"
            "in_review" -> "In review"
            else -> "Not verified"
        }
        "muted_words.count" -> count(summaries.mutedWords)
        "interests.count" -> count(summaries.interests)
        "checkup.state" -> if (value("checkup.completed_at").isJsonNull) "Not done" else "Done"
        "account_status.standing" -> when (summaries.accountStatus) {
            "limited" -> "Limited"
            "at_risk" -> "At risk"
            else -> "Good standing"
        }
        "notifications.pause_summary" -> pauseSummary()
        "display.theme" -> optionLabel("display.theme")
        "storage.size" -> storageText
        "app.version" -> "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
        "always_on" -> "Always on"
        else -> if (src.startsWith("lists.") && src.endsWith(".count")) {
            count(summaries.lists[src.removePrefix("lists.").removeSuffix(".count")] ?: 0)
        } else {
            null
        }
    }

    private fun count(n: Int): String? = n.takeIf { it > 0 }?.toString()

    /** "Off", "Until 14:30" or "Until 8:00 tomorrow", in the phone's 12 or 24 hour setting. */
    private fun pauseSummary(): String {
        val until = runCatching { Instant.parse(str("notifications.paused_until").orEmpty()) }.getOrNull()
        if (until == null || !until.isAfter(Instant.now())) return "Off"
        return "Until ${untilText(until)}"
    }

    private fun timeText(ms: Long): String = DateFormat.getTimeFormat(context).format(Date(ms))

    /** "14:30", or "8:00 tomorrow" when [until] is not today, in the phone's 12 or 24 hour setting. */
    internal fun untilText(until: Instant): String {
        val time = timeText(until.toEpochMilli())
        val zone = ZoneId.systemDefault()
        val later = until.atZone(zone).toLocalDate() != LocalDate.now(zone)
        return if (later) "$time tomorrow" else time
    }

    /** A time of day ("09:00", or "9:00 AM") in the phone's 12 or 24 hour setting. */
    fun clockText(t: LocalTime): String =
        timeText(t.atDate(LocalDate.now()).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli())

    // ── Study mode (A6.9) ───────────────────────────────────────────────────

    /** The study days, 1 (Monday) to 7; the schedule's default Monday to Friday when none is stored. */
    internal fun studyDays(): Set<Int> =
        (value("study.days") as? JsonArray)
            ?.mapNotNull { it.intValueOrNull }
            ?.filter { it in 1..7 }
            ?.toSet()
            ?.takeIf { it.isNotEmpty() }
            ?: setOf(1, 2, 3, 4, 5)

    /** The study keys as one [StudyMode.Plan]; a key that is missing or unreadable reads as the schema's default. */
    internal fun studyPlan(): StudyMode.Plan {
        val manual = str("study.manual_until")
        return StudyMode.Plan(
            scheduleOn = bool("study.schedule_on"),
            days = studyDays(),
            from = StudyMode.parseHhmm(str("study.from")) ?: LocalTime.of(9, 0),
            to = StudyMode.parseHhmm(str("study.to")) ?: LocalTime.of(17, 0),
            manualForever = manual == "forever",
            manualUntil = manual?.let { runCatching { Instant.parse(it) }.getOrNull() },
            skipUntil = str("study.skip_until")?.let { runCatching { Instant.parse(it) }.getOrNull() },
        )
    }

    /** "Weekdays 09:00–17:00". */
    internal fun studyScheduleText(plan: StudyMode.Plan): String =
        "${StudyMode.daysLabel(plan.days)} ${clockText(plan.from)}–${clockText(plan.to)}"

    /** `study.summary` (A2.3): "Off", "On until 18:30", or "Weekdays 09:00–17:00". */
    private fun studySummary(): String {
        val plan = studyPlan()
        return when (val status = StudyMode.status(plan, ZonedDateTime.now())) {
            is StudyMode.Status.On -> status.until?.let { "On until ${untilText(it)}" } ?: "On"
            StudyMode.Status.Scheduled -> studyScheduleText(plan)
            StudyMode.Status.Off -> "Off"
        }
    }

    // ── Cache ───────────────────────────────────────────────────────────────

    /** Takes the server's answer, keeping any value whose save is still in flight. */
    private fun adopt(account: String, answer: SettingsAnswerDto) {
        val merged = answer.values.toMutableMap()
        pending.forEach { (key, p) -> merged[key] = p.value }
        values = merged
        answer.values[CAPTIONS].boolOrNull?.let { DeviceSettings.mirrorCaptions(context, it) }
        supported = answer.supported.toSet()
        summaries = answer.summaries
        cachePrefs.edit()
            .putString(
                cacheKey(account),
                CACHE_JSON.encodeToString(CachedSettings.serializer(), CachedSettings(answer.values, answer.supported)),
            )
            .apply()
    }

    private fun restoreCache(account: String) {
        clearMemory()
        cachedFor = account
        cachePrefs.getString(cacheKey(account), null)
            ?.let { runCatching { CACHE_JSON.decodeFromString(CachedSettings.serializer(), it) }.getOrNull() }
            ?.let {
                values = it.values
                supported = it.supported.toSet()
            }
    }

    private fun clearMemory() {
        values = emptyMap()
        supported = emptySet()
        summaries = SettingsSummariesDto()
        loadState = Load.IDLE
        pending.clear()
        cachedFor = null
    }

    /** Forgets everything, in memory and on disk (sign-out, account switch). Preferences only — nothing secret. */
    private fun reset() {
        clearMemory()
        cachePrefs.edit().clear().apply()
    }

    private fun cacheKey(account: String) = "cache.$account"

    companion object {
        private const val THEME = "display.theme"
        private const val CAPTIONS = "a11y.captions"
        private val USER_COLUMN_KEYS = setOf("privacy.private_account", "messages.who")
        private val CACHE_JSON = Json { ignoreUnknownKeys = true }

        /**
         * Once the server says 404 or 501 the drawer opens today's screen for the
         * rest of the process (A3.4). A flag here, not on an instance, because the
         * drawer asks before any store has been built.
         */
        @Volatile
        var fallbackForSession: Boolean = false
            private set
    }
}
