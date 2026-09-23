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

    private companion object {
        const val KEY = "words"
    }
}
