package com.lokips.android.ui.theme

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * The user's light/dark choice from the drawer toggle. `null` = never chosen,
 * so the app follows the system (the old behaviour). Compose state, so
 * [MainActivity] re-themes the moment it flips; persisted in SharedPreferences
 * so it survives a restart.
 */
object ThemeMode {
    private const val PREFS = "lokips_ui"
    private const val KEY_DARK = "dark"

    var dark by mutableStateOf<Boolean?>(null)
        private set

    fun load(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        dark = if (prefs.contains(KEY_DARK)) prefs.getBoolean(KEY_DARK, false) else null
    }

    fun set(context: Context, value: Boolean) {
        dark = value
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_DARK, value).apply()
    }

    /** Back to following the system — Settings' "System" theme (the drawer toggle only sets light or dark). */
    fun clear(context: Context) {
        dark = null
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_DARK).apply()
    }
}
