package com.lokips.android.core.analytics

import android.util.Log
import com.lokips.android.BuildConfig

/**
 * The app's one place to say "this happened" (handoff item 1, D1).
 *
 * Events reach `POST /api/v1/events` through [EventPoster], which installs itself as
 * [Analytics.sink] at launch. The server only accepts names in
 * `backend/src/lib/analytics/catalogue.ts` (the settings events were added 1 Nov), and
 * answers `unknown_event` for the rest. Until the poster starts, events go to the debug log.
 *
 * Rules the callers keep (D1): no names, handles, emails, typed text, search
 * queries or list members in any property.
 */
interface AnalyticsSink {
    fun track(event: String, props: Map<String, Any?>)
}

/** Debug builds only; a release build records nothing until a real sink is installed. */
private object LogSink : AnalyticsSink {
    override fun track(event: String, props: Map<String, Any?>) {
        if (BuildConfig.DEBUG) Log.d("Analytics", "$event $props")
    }
}

object Analytics {
    @Volatile
    var sink: AnalyticsSink = LogSink

    /** Never throws: analytics must not be able to break the screen that sent it. */
    fun track(event: String, vararg props: Pair<String, Any?>) {
        runCatching { sink.track(event, props.toMap()) }
    }
}
