package com.lokips.android.ui.feature.messages

import com.lokips.android.data.model.ActivityEntry

/*
 * "typing…" and "{first name} is recording…" (messages spec A7 / A14). The backend keeps who is
 * typing or recording in memory for 8 s (messageView.ts `setActivity` / `activityFor`) and the thread
 * response carries it as `activity`, so this side sends a heartbeat while something is going on
 * and reads the list back on each poll. Everything here is pure; the view-model drives it.
 */

/** The server forgets a state after 8 s; a beat every 3 s keeps it alive (POST /conversations/:id/activity, 120 a minute). */
internal const val ACTIVITY_BEAT_MS = 3_000L

/** The thread is polled this often while it is open: fast enough that "typing…" shows within about three seconds. */
internal const val THREAD_POLL_MS = 3_000L

/** "typing" is announced until this long after the last key, so a half-written message left alone goes quiet. */
internal const val TYPING_IDLE_MS = 5_000L

/** What this person tells the server: recording outranks typing, typing needs a key within [TYPING_IDLE_MS], else idle. */
internal fun ownActivity(recording: Boolean, draft: String, sinceKeyMs: Long): String = when {
    recording -> "recording"
    draft.isNotBlank() && sinceKeyMs < TYPING_IDLE_MS -> "typing"
    else -> "idle"
}

/**
 * The other person's state from the polled thread, or null when nothing (or a state this build
 * doesn't know) is going on. The server never lists the viewer; [otherId] narrows it to the one
 * person this header belongs to. Recording outranks typing.
 */
internal fun peerActivity(entries: List<ActivityEntry>, otherId: String?): String? {
    val theirs = if (otherId == null) entries else entries.filter { it.userId == otherId }
    return when {
        theirs.any { it.state == "recording" } -> "recording"
        theirs.any { it.state == "typing" } -> "typing"
        else -> null
    }
}

/** The line that takes the `@handle`'s place in the header: "typing…" or "Riya is recording…". */
internal fun activityLine(state: String?, firstName: String): String? = when (state) {
    "typing" -> "typing…"
    "recording" -> "$firstName is recording…"
    else -> null
}
