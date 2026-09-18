package com.lokips.android.ui.feature.settings

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class LocalSettingsStore @Inject constructor(
    @ApplicationContext context: Context,
) {
    private val prefs = context.getSharedPreferences("lokips_settings", Context.MODE_PRIVATE)

    var discoverability: Boolean
        get() = prefs.getBoolean(KEY_DISCOVERABILITY, true)
        set(value) = prefs.edit().putBoolean(KEY_DISCOVERABILITY, value).apply()

    var showLocation: Boolean
        get() = prefs.getBoolean(KEY_SHOW_LOCATION, false)
        set(value) = prefs.edit().putBoolean(KEY_SHOW_LOCATION, value).apply()

    var pushNotifications: Boolean
        get() = prefs.getBoolean(KEY_PUSH, true)
        set(value) = prefs.edit().putBoolean(KEY_PUSH, value).apply()

    var emailNotifications: Boolean
        get() = prefs.getBoolean(KEY_EMAIL, true)
        set(value) = prefs.edit().putBoolean(KEY_EMAIL, value).apply()

    var notifyLikes: Boolean
        get() = prefs.getBoolean(KEY_NOTIFY_LIKES, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIFY_LIKES, value).apply()

    var notifyComments: Boolean
        get() = prefs.getBoolean(KEY_NOTIFY_COMMENTS, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIFY_COMMENTS, value).apply()

    var notifyFollowers: Boolean
        get() = prefs.getBoolean(KEY_NOTIFY_FOLLOWERS, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIFY_FOLLOWERS, value).apply()

    var notifyMentions: Boolean
        get() = prefs.getBoolean(KEY_NOTIFY_MENTIONS, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIFY_MENTIONS, value).apply()

    var notifyMessages: Boolean
        get() = prefs.getBoolean(KEY_NOTIFY_MESSAGES, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIFY_MESSAGES, value).apply()

    var showSensitive: Boolean
        get() = prefs.getBoolean(KEY_SHOW_SENSITIVE, false)
        set(value) = prefs.edit().putBoolean(KEY_SHOW_SENSITIVE, value).apply()

    var theme: String
        get() = prefs.getString(KEY_THEME, "light") ?: "light"
        set(value) = prefs.edit().putString(KEY_THEME, value).apply()

    private companion object {
        const val KEY_DISCOVERABILITY = "set_discoverability"
        const val KEY_SHOW_LOCATION = "set_showLocation"
        const val KEY_PUSH = "set_pushNotifications"
        const val KEY_EMAIL = "set_emailNotifications"
        const val KEY_NOTIFY_LIKES = "set_notifyLikes"
        const val KEY_NOTIFY_COMMENTS = "set_notifyComments"
        const val KEY_NOTIFY_FOLLOWERS = "set_notifyFollowers"
        const val KEY_NOTIFY_MENTIONS = "set_notifyMentions"
        const val KEY_NOTIFY_MESSAGES = "set_notifyMessages"
        const val KEY_SHOW_SENSITIVE = "set_showSensitive"
        const val KEY_THEME = "lokips_theme"
    }
}
