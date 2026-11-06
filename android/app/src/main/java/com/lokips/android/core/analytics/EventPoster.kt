package com.lokips.android.core.analytics

import android.content.Context
import android.os.SystemClock
import com.lokips.android.BuildConfig
import com.lokips.android.data.remote.LokipsApi
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import javax.inject.Inject
import javax.inject.Singleton

@Serializable
data class ClientEventPayload(
    val event_id: String,
    val event_name: String,
    val occurred_at: Long,
    val anonymous_id: String,
    val session_id: String,
    val platform: String = "android",
    val app_version: String,
    val props: Map<String, JsonElement>,
)

@Serializable
data class ClientEventBatch(val events: List<ClientEventPayload>)

/**
 * The [AnalyticsSink] that reaches the server: events queue in memory and go to
 * `POST /api/v1/events` in batches of up to 50 (event tracking v3, section 4.5), every
 * 15 seconds or as soon as 20 are waiting. The server answers 200 with a verdict per
 * event, so a batch is never retried for one bad event; a network failure puts the batch
 * back, capped at 500 queued events so a long offline spell cannot grow without bound.
 */
@Singleton
class EventPoster @Inject constructor(
    private val api: LokipsApi,
    @ApplicationContext private val context: Context,
) : AnalyticsSink, DefaultLifecycleObserver {
    private val queue = ConcurrentLinkedQueue<ClientEventPayload>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    /**
     * The session this process is in. Not a `val`: a session ends after
     * [SESSION_IDLE_MS] in the background, and coming back starts a new one —
     * the same rule the web sender and the iOS tracker use, so "sessions" means
     * one thing across all three clients.
     */
    @Volatile private var session = UUID.randomUUID().toString()
    @Volatile private var backgroundedAt: Long? = null
    private val anonymous: String by lazy {
        val prefs = context.getSharedPreferences("lokips_analytics", Context.MODE_PRIVATE)
        prefs.getString("anonymous_id", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("anonymous_id", it).apply() }
    }

    /** Installs this as the app's sink and starts the flush loop. Call once, from Application. */
    fun start() {
        Analytics.sink = this
        ProcessLifecycleOwner.get().lifecycle.addObserver(this)
        // A process launch is a cold start by definition. Emitted here rather
        // than from an activity so it is counted once per launch, whichever
        // screen the app opens on.
        Analytics.track("session_started", "source" to "cold")
        scope.launch {
            while (true) {
                delay(FLUSH_MS)
                flush()
            }
        }
    }

    override fun onStop(owner: LifecycleOwner) {
        backgroundedAt = SystemClock.elapsedRealtime()
        // Flush on the way out: an app that is killed in the background would
        // otherwise take up to FLUSH_MS of events with it.
        scope.launch { flush() }
    }

    override fun onStart(owner: LifecycleOwner) {
        val since = backgroundedAt ?: return // the cold start, already counted
        backgroundedAt = null
        if (SystemClock.elapsedRealtime() - since < SESSION_IDLE_MS) return
        // Away long enough to count as a new visit.
        session = UUID.randomUUID().toString()
        Analytics.track("session_started", "source" to "background_resume")
    }

    override fun track(event: String, props: Map<String, Any?>) {
        if (queue.size >= MAX_QUEUED) queue.poll()
        queue.add(
            ClientEventPayload(
                event_id = UUID.randomUUID().toString(),
                event_name = event,
                occurred_at = System.currentTimeMillis(),
                anonymous_id = anonymous,
                session_id = session,
                app_version = BuildConfig.VERSION_NAME,
                props = props.mapValues { (_, v) -> v.toJson() },
            ),
        )
        if (queue.size >= EAGER_AT) scope.launch { flush() }
    }

    private suspend fun flush() {
        val batch = ArrayList<ClientEventPayload>(MAX_BATCH)
        while (batch.size < MAX_BATCH) batch.add(queue.poll() ?: break)
        if (batch.isEmpty()) return
        runCatching { api.postEvents(ClientEventBatch(batch)) }
            .onFailure { batch.forEach(queue::add) }
    }

    private fun Any?.toJson(): JsonElement = when (this) {
        null -> JsonNull
        is Boolean -> JsonPrimitive(this)
        is Number -> JsonPrimitive(this)
        else -> JsonPrimitive(toString().take(200))
    }

    private companion object {
        const val FLUSH_MS = 15_000L
        const val EAGER_AT = 20
        const val MAX_BATCH = 50
        const val MAX_QUEUED = 500
        /** 30 minutes in the background ends the session (web and iOS agree). */
        const val SESSION_IDLE_MS = 30 * 60 * 1000L
    }
}
