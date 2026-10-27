package com.lokips.android.core.common

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Client-side muted-words filter — port of iOS `MutedWords` (web parity:
 * `lokips_muted_words`). Used to hide posts whose content contains a muted term.
 * Empty by default; Settings → Muted words manages the list (Phase 4).
 */
@Singleton
class MutedWords @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val prefs = context.getSharedPreferences("lokips_muted_words", Context.MODE_PRIVATE)

    val words: Set<String>
        get() = prefs.getStringSet(KEY, emptySet()).orEmpty()

    fun add(word: String) {
        val w = word.trim().lowercase()
        if (w.isNotEmpty()) prefs.edit().putStringSet(KEY, words + w).apply()
    }

    fun remove(word: String) {
        prefs.edit().putStringSet(KEY, words - word.trim().lowercase()).apply()
    }

    fun isMuted(content: String): Boolean {
        val current = words
        if (current.isEmpty()) return false
        val lower = content.lowercase()
        return current.any { lower.contains(it) }
    }

    /** The list as `GET /feed`'s `muted` parameter; null when nothing is muted. */
    fun feedQuery(): String? = mutedWordsFeedQuery(words)

    private companion object {
        const val KEY = "words"
    }
}

/** Most muted words the feed request carries, and the longest each may be. */
internal const val FEED_MUTED_MAX_ENTRIES = 50
internal const val FEED_MUTED_MAX_LENGTH = 60

/**
 * Most UTF-8 bytes the entries may take, one more each for its separator.
 * Percent-encoding triples a non-Latin entry, and the request line has to stay
 * well inside the server's 16 KB header limit (a 431 would lose the feed, and
 * the retry without `muted` only catches a 400). Same budget as iOS.
 */
internal const val FEED_MUTED_MAX_BYTES = 3_200

private val LINE_BREAKS = Regex("[\\r\\n]+")

/**
 * [words] as the feed's `muted` parameter: each trimmed and cut to
 * [FEED_MUTED_MAX_LENGTH] characters, in a stable order (so the same list
 * always sends the same value), joined by newlines. It stops at
 * [FEED_MUTED_MAX_ENTRIES] entries or [FEED_MUTED_MAX_BYTES], whichever comes
 * first. Null when there are none, so the parameter is left off.
 */
internal fun mutedWordsFeedQuery(words: Collection<String>): String? {
    val entries = mutableListOf<String>()
    var bytes = 0
    val candidates = words.asSequence().map(::feedEntry).filter { it.isNotEmpty() }.distinct().sorted()
    for (entry in candidates) {
        if (entries.size == FEED_MUTED_MAX_ENTRIES) break
        bytes += entry.toByteArray(Charsets.UTF_8).size + 1
        if (bytes > FEED_MUTED_MAX_BYTES) break
        entries += entry
    }
    return entries.takeIf { it.isNotEmpty() }?.joinToString("\n")
}

/**
 * One muted word as a feed entry: on one line (a line break inside it would
 * split it in two on the server), trimmed, and cut to [FEED_MUTED_MAX_LENGTH]
 * UTF-16 units, the server's count. The cut never splits a surrogate pair: half
 * an emoji isn't valid UTF-8, and OkHttp would send it as "?".
 */
private fun feedEntry(word: String): String {
    val line = word.replace(LINE_BREAKS, " ").trim()
    if (line.length <= FEED_MUTED_MAX_LENGTH) return line
    var end = FEED_MUTED_MAX_LENGTH
    if (Character.isHighSurrogate(line[end - 1])) end--
    return line.substring(0, end).trim()
}
