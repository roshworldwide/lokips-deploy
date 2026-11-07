package com.lokips.android.work

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.SendMessagePayload
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import okhttp3.RequestBody
import okio.Buffer
import okio.BufferedSink
import okio.ForwardingSink
import okio.buffer
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

/*
 * Chat media uploads that survive the process (messages, spec B2: "OkHttp streaming from the file,
 * in a WorkManager job (expedited; foreground ...)"). **The expedited/foreground half of that spec
 * line is deliberately not implemented** — see [MessageUploadWorker].
 *
 * The chat stages the bytes in cache/outgoing/ (a photo picker's content URI is only good while the
 * process lives), hands a job to WorkManager and watches it. The worker does the whole send:
 * ticket, PUT, then POST the message with the bubble's own clientId, so a retry after a half-done
 * attempt never produces two messages and a finished upload is never repeated (the mediaId is kept).
 */

/** One media, voice or file message on its way. The `payload` (caption, voice waveform) lives in [OutboxStore]. */
internal data class OutboxJob(
    /** Who is sending. The request carries the active account's token, so a different account must not run it. */
    val accountId: String,
    val conversationId: String,
    /** The bubble's idempotency key: it names the unique work and rides on the send. */
    val clientId: String,
    /** The upload ticket's kind: `image`, `video`, `voice` or `file`. */
    val kind: String,
    val contentType: String,
    /** A file's own name (tickets require it for `file`); null otherwise. */
    val name: String?,
    /** Absolute path of the bytes, in this app's storage. */
    val path: String,
    /** First name for the notification ("To Riya"). */
    val recipient: String?,
    /** `SendMessagePayload` as JSON, without clientId and mediaIds. WorkManager's Data caps at 10 KB, so it is stored aside. */
    val payloadJson: String,
) {
    fun toData(): Data = Data.Builder()
        .putString(ACCOUNT, accountId)
        .putString(CONVERSATION, conversationId)
        .putString(CLIENT, clientId)
        .putString(KIND, kind)
        .putString(CONTENT_TYPE, contentType)
        .putString(NAME, name)
        .putString(PATH, path)
        .putString(RECIPIENT, recipient)
        .build()

    companion object {
        private const val ACCOUNT = "account"
        private const val CONVERSATION = "conversation"
        private const val CLIENT = "client"
        private const val KIND = "kind"
        private const val CONTENT_TYPE = "contentType"
        private const val NAME = "name"
        private const val PATH = "path"
        private const val RECIPIENT = "recipient"

        /** The job a worker was started with, minus the payload (fetch it from [OutboxStore]); null if anything essential is missing. */
        fun from(data: Data): OutboxJob? {
            return OutboxJob(
                accountId = data.getString(ACCOUNT) ?: return null,
                conversationId = data.getString(CONVERSATION) ?: return null,
                clientId = data.getString(CLIENT) ?: return null,
                kind = data.getString(KIND) ?: return null,
                contentType = data.getString(CONTENT_TYPE) ?: return null,
                name = data.getString(NAME),
                path = data.getString(PATH) ?: return null,
                recipient = data.getString(RECIPIENT),
                payloadJson = "",
            )
        }
    }
}

/** What the bubble should show for a queued upload. */
internal sealed interface OutboxState {
    /** Queued, or waiting for a connection. */
    data object Waiting : OutboxState

    data class Uploading(val fraction: Float) : OutboxState

    /**
     * Between attempts. The bubble says "Not sent. Tap to retry." (A10) while WorkManager tries
     * again by itself; a tap makes it go now.
     */
    data object Retrying : OutboxState

    data class Sent(val messageId: String?) : OutboxState

    /** Out of attempts, or refused for good. */
    data class Failed(val reason: String?) : OutboxState

    val isFinal: Boolean get() = this is Sent || this is Failed
}

/** WorkManager's view of one job as a bubble state. Pure, so it is tested without WorkManager. */
internal fun outboxState(state: WorkInfo.State?, attempts: Int, progress: Float, messageId: String?, error: String?): OutboxState =
    when (state) {
        WorkInfo.State.RUNNING -> OutboxState.Uploading(progress.coerceIn(0f, 1f))
        WorkInfo.State.SUCCEEDED -> OutboxState.Sent(messageId)
        WorkInfo.State.FAILED -> OutboxState.Failed(error)
        // Queued again after an attempt that stopped (the network went, the server was busy).
        WorkInfo.State.ENQUEUED -> if (attempts > 0) OutboxState.Retrying else OutboxState.Waiting
        WorkInfo.State.BLOCKED, WorkInfo.State.CANCELLED, null -> OutboxState.Waiting
    }

/** Worth another try: no connection, a timeout, the server busy or down. A refusal (403, 422 ...) will not change. */
internal fun isTransient(e: Throwable): Boolean = when (e) {
    is ApiError.Network, is ApiError.RateLimited -> true
    is ApiError.Server -> e.statusCode >= 500
    is ApiError -> false
    is IOException -> true
    else -> false
}

/** A payload and the finished upload's `mediaId`, kept apart from WorkManager's 10 KB Data. */
internal object OutboxStore {
    private const val PREFS = "lokips_outbox"

    /** An upload ticket lives 24 h on the server (`TICKET_TTL_MS`); half of that is safe to reuse. */
    const val MEDIA_TTL_MS = 12 * 60 * 60 * 1000L

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** `commit`, not `apply`: the job must find it even if the process dies a moment after it is queued. */
    fun putPayload(context: Context, clientId: String, json: String) {
        prefs(context).edit().putString("p.$clientId", json).commit()
    }

    fun payload(context: Context, clientId: String): String? = prefs(context).getString("p.$clientId", null)

    fun putMediaId(context: Context, clientId: String, mediaId: String, now: Long = System.currentTimeMillis()) {
        prefs(context).edit().putString("m.$clientId", "$mediaId|$now").apply()
    }

    fun mediaId(context: Context, clientId: String, now: Long = System.currentTimeMillis()): String? =
        parseMediaMemo(prefs(context).getString("m.$clientId", null), now)

    fun forgetMedia(context: Context, clientId: String) {
        prefs(context).edit().remove("m.$clientId").apply()
    }

    fun forget(context: Context, clientId: String) {
        prefs(context).edit().remove("p.$clientId").remove("m.$clientId").apply()
    }
}

/** `mediaId|savedAtMs` back to the id, or null when it is missing, malformed or older than [OutboxStore.MEDIA_TTL_MS]. */
internal fun parseMediaMemo(raw: String?, now: Long): String? {
    if (raw == null) return null
    val at = raw.lastIndexOf('|')
    if (at <= 0) return null
    val saved = raw.substring(at + 1).toLongOrNull() ?: return null
    return raw.substring(0, at).takeIf { now - saved in 0..OutboxStore.MEDIA_TTL_MS }
}

internal object MessageOutbox {
    private const val TAG = "message-outbox"
    private const val STAGING = "outgoing"
    private const val STALE_MS = 3L * 24 * 60 * 60 * 1000

    /** WorkManager gives up after this many starts (each retry and each connection drop counts). */
    const val MAX_ATTEMPTS = 5

    const val KEY_PROGRESS = "progress"
    const val KEY_MESSAGE_ID = "messageId"
    const val KEY_ERROR = "error"

    /** The payload on disk is a `SendMessagePayload`; defaults are left out and read back as defaults. */
    val json = Json { ignoreUnknownKeys = true }

    fun encode(payload: SendMessagePayload): String = json.encodeToString(SendMessagePayload.serializer(), payload)

    fun uniqueName(clientId: String) = "message-outbox-$clientId"

    /** `cache/outgoing/`: bytes copied out of a picker, waiting for (or surviving) their upload. */
    fun stagingDir(context: Context): File = File(context.cacheDir, STAGING).apply { mkdirs() }

    /** True for a file this outbox made, which the worker may delete once the message is sent. */
    fun isStaged(context: Context, file: File): Boolean =
        runCatching { file.canonicalFile.parentFile == stagingDir(context).canonicalFile }.getOrDefault(false)

    /**
     * Queues the upload and send and returns the work's id, which [states] watches. Network-
     * constrained, with exponential back-off. Replaces a job of the same clientId, which is what
     * "Tap to retry" does.
     *
     * **Not `setExpedited`** (dropped 2026-11-06 with the foreground service). On `minSdk 24`
     * expedited work runs as a foreground service below API 31, so WorkManager demands a
     * `getForegroundInfo()` override and throws `IllegalStateException` without one — the two go
     * together, and neither comes back without the Play declaration. See [MessageUploadWorker].
     */
    fun enqueue(context: Context, job: OutboxJob): UUID {
        OutboxStore.putPayload(context, job.clientId, job.payloadJson)
        val request = OneTimeWorkRequestBuilder<MessageUploadWorker>()
            .setInputData(job.toData())
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
            .addTag(TAG)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(uniqueName(job.clientId), ExistingWorkPolicy.REPLACE, request)
        return request.id
    }

    /** Stops the job and throws its leftovers away (Cancel on a bubble). */
    fun cancel(context: Context, clientId: String, staged: File?) {
        WorkManager.getInstance(context).cancelUniqueWork(uniqueName(clientId))
        OutboxStore.forget(context, clientId)
        staged?.takeIf { isStaged(context, it) }?.delete()
    }

    /**
     * One queued job's state as it changes. Watched by the work's own id, not its unique name: after
     * a retry replaces a job that had failed, a name would still show the old one's FAILED for a moment.
     */
    fun states(context: Context, workId: UUID): Flow<OutboxState> =
        WorkManager.getInstance(context).getWorkInfoByIdFlow(workId).map { info ->
            outboxState(
                state = info?.state,
                attempts = info?.runAttemptCount ?: 0,
                progress = info?.progress?.getFloat(KEY_PROGRESS, 0f) ?: 0f,
                messageId = info?.outputData?.getString(KEY_MESSAGE_ID),
                error = info?.outputData?.getString(KEY_ERROR),
            )
        }

    /** Staged files nobody came back for in three days. Call off the main thread. */
    fun sweep(context: Context, now: Long = System.currentTimeMillis()) {
        stagingDir(context).listFiles()?.forEach { f ->
            if (now - f.lastModified() > STALE_MS) {
                OutboxStore.forget(context, f.nameWithoutExtension)
                f.delete()
            }
        }
    }
}

/** Streams [this] and reports 0..1 as the body goes out; the rest is the original body. */
internal fun RequestBody.reporting(report: (Float) -> Unit): RequestBody {
    val inner = this
    return object : RequestBody() {
        override fun contentType() = inner.contentType()
        override fun contentLength() = inner.contentLength()
        override fun writeTo(sink: BufferedSink) {
            val total = inner.contentLength().coerceAtLeast(1L)
            val counting = object : ForwardingSink(sink) {
                var written = 0L
                override fun write(source: Buffer, byteCount: Long) {
                    super.write(source, byteCount)
                    written += byteCount
                    report((written.toFloat() / total).coerceAtMost(1f))
                }
            }
            val out = counting.buffer()
            inner.writeTo(out)
            out.flush()
        }
    }
}
