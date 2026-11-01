package com.lokips.android.store

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue

/**
 * The four kinds of chat attachment that Settings > Media and data > "Auto-download in chats"
 * governs (spec B8: `media.download.*`, this device only). [default] is the schema's default, the
 * answer until the person changes the row.
 */
enum class DownloadKind(val key: String, val default: String) {
    Photos("media.download.photos", "all"),
    Voice("media.download.voice", "all"),
    Videos("media.download.videos", "wifi"),
    Files("media.download.files", "never"),
}

/**
 * B8 `shouldAutoDownload(kind)`, with the phone's state passed in so it is a pure rule: `all` always,
 * `wifi` only on Wi-Fi (or ethernet), `never` never. A missing or unknown [mode] reads as the kind's
 * default, so a value written by a newer build cannot switch downloads on by accident.
 */
fun shouldAutoDownload(kind: DownloadKind, mode: String?, onWifi: Boolean): Boolean {
    fun allows(value: String): Boolean? = when (value) {
        "all" -> true
        "wifi" -> onWifi
        "never" -> false
        else -> null
    }
    return mode?.let { allows(it) } ?: allows(kind.default) ?: false
}

/** Whether a received attachment of [kind] may download by itself on this phone right now. */
fun DeviceSettings.autoDownload(context: Context, kind: DownloadKind): Boolean =
    shouldAutoDownload(kind, string(context, kind.key, kind.default), onWifi(context))

/**
 * Messages whose download the person asked for with a tap. A bubble that showed "Download" keeps
 * showing its media after that, in this chat and the next time the app opens, whatever the
 * setting says. Message ids are unique across accounts, so this is plain device state like
 * [DeviceSettings] and the voice "played" list; it keeps the 500 newest.
 */
object ChatDownloads {
    private const val PREFS = "lokips_chat_downloads"
    private const val KEY = "ids"
    private const val MAX = 500

    private var tick by mutableIntStateOf(0)
    private var ids: LinkedHashSet<String>? = null

    /** Reading this inside a composable subscribes it to later marks. */
    private fun observe(): Int = tick

    private fun load(context: Context): LinkedHashSet<String> = ids ?: context.applicationContext
        .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .getString(KEY, "")
        .orEmpty()
        .split(',')
        .filter { it.isNotEmpty() }
        .toCollection(LinkedHashSet())
        .also { ids = it }

    @Synchronized
    fun has(context: Context, messageId: String): Boolean {
        observe()
        return messageId in load(context)
    }

    @Synchronized
    fun mark(context: Context, messageId: String) {
        val set = load(context)
        set.remove(messageId)
        set.add(messageId)
        while (set.size > MAX) set.remove(set.first())
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY, set.joinToString(",")).apply()
        tick++
    }
}
