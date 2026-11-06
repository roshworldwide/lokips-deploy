package com.lokips.android.core.common

import android.content.Context

/**
 * The handoff's flags (27 Oct 2026, START_HERE §6), with a per-device override
 * in prefs `lokips_flags`.
 *
 * **Every flag is on by default, in release as well as debug** (owner,
 * 31 Oct 2026: "they are not experimental but real features that need to be
 * shipped to production", then "turn all on, and make it on by default").
 * START_HERE §6's "staff only until tested" was a rollout instruction, not a
 * property of the features, and it has been lifted.
 *
 * So these are no longer a staging mechanism. Two consequences worth knowing
 * before adding a flag or a call site:
 *
 *  - **An unfinished feature must not be wired to a flag.** A default-on flag
 *    hides nothing, so half-built work reaches users with the next release. The
 *    protection is to leave the entry point unwired until the feature is done —
 *    which is how [Flag.SETTINGS_V2] was handled while item 1 was being written.
 *    It now gates the Settings & Privacy entry (`settingsDestination`); a row
 *    whose screen or device setting this build lacks stays hidden by
 *    `SettingsBuild`, not by this flag.
 *  - **[Flag.MESSAGES_GIF] gates the plus sheet's GIF row.** On, it opens the GIF
 *    picker (`GifPickerSheet`); off, the row is dimmed "Coming soon". The server
 *    decides whether GIFs work at all (no `GIPHY_API_KEY`: the GIF routes answer
 *    503 and the picker says so).
 *
 * **There is no kill switch worth the name.** Android has no remote config, so
 * the override below is reachable only through adb or a debugger — these are
 * effectively build-time constants. A feature that misbehaves in production
 * needs another release, which is the argument for walking each flow on a real
 * phone before shipping, not for leaving it off.
 *
 * Note what the item-3 flags do *not* gate (handoff item 3, D3: "received data
 * always renders, whatever the flags"). A `drop_mention` card, the mention
 * stickers drawn in the viewer and their tappable chip are unflagged — the
 * server already sends them to iOS, and a build that hid them would show an
 * empty bubble instead. The flags cover only what this app *sends or offers*:
 * the composer's mention tool, the "Add to your drop" button, and the ring.
 */
// ponytail: local flags only. With no remote config these cannot be turned off
// remotely, so each one is really just a build-time constant with an adb escape
// hatch. Move to a server-driven config when one exists, keeping these keys.
object FeatureFlags {
    enum class Flag(val key: String) {
        SETTINGS_V2("settings_v2"),
        MESSAGES_COMPOSER_V2("messages_composer_v2"),
        MESSAGES_GIF("messages_gif_enabled"),
        MESSAGES_ACTIONS_V2("messages_actions_v2"),
        MESSAGES_REACTIONS("messages_reactions"),
        DROPS_REPORT_V1("drops_report_v1"),
        DROPS_MENTIONS_V1("drops_mentions_v1"),
        DROPS_RESHARE_V1("drops_reshare_v1"),
        PROFILE_DROP_RING_V1("profile_drop_ring_v1"),

        /**
         * Refer & User Fest (pack, 4 Nov 2026, D2). Gates the side-menu row and
         * the device check.
         *
         * **On, like the rest, by the owner's call (4 Nov).** The backend's
         * Part C shipped on 6 Nov (`android/docs/refer-backend-todo.md`), so
         * the row is in the menu and the section loads. A 404 is still
         * handled as `ReferViewModel.Remote.Unavailable` — "Coming soon",
         * not "Couldn't load this." — which is what this build shows against
         * an older deploy or with `REFER_ENABLED` off. It is also the one case where
         * this flag file's own rule — "never wire an unfinished feature to a
         * default-on flag" — is being set aside knowingly, so if a release
         * goes out before the backend does, this row goes out with it.
         */
        REFER_V1("refer_v1"),
    }

    /**
     * On unless this device says otherwise.
     *
     * The `BuildConfig.DEBUG` this used to depend on is deliberately gone: a
     * feature that behaves one way in the build you test and another in the
     * build you ship is the one you cannot test.
     */
    fun isOn(context: Context, flag: Flag): Boolean =
        context.getSharedPreferences("lokips_flags", Context.MODE_PRIVATE).getBoolean(flag.key, true)

    fun set(context: Context, flag: Flag, on: Boolean) {
        context.getSharedPreferences("lokips_flags", Context.MODE_PRIVATE).edit().putBoolean(flag.key, on).apply()
    }
}
