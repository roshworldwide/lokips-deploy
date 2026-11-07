package com.lokips.android.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.repository.MessageRepository
import com.lokips.android.store.InboxStore
import com.lokips.android.store.SessionManager
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * What the worker needs from the app graph. WorkManager builds workers itself, so they reach Hilt
 * through this entry point rather than through hilt-work's factory (one dependency fewer, and the
 * default WorkManager initializer stays).
 */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface OutboxEntryPoint {
    fun messageRepository(): MessageRepository
    fun sessionManager(): SessionManager
    fun inboxStore(): InboxStore
}

/** A message in one conversation goes out in the order it was queued: one at a time per chat. */
private val locks = ConcurrentHashMap<String, Mutex>()

// ponytail: workers start in queue order and Mutex is fair, so the order holds in practice, but
// WorkManager makes no promise. Chain the work (APPEND_OR_REPLACE) if a swap is ever seen; it
// would make Cancel on one bubble cancel the ones queued after it, which is why it is not used.
private fun lockFor(conversationId: String): Mutex = locks.getOrPut(conversationId) { Mutex() }

/** Progress updates at most this often (a fraction of the file). */
private const val REPORT_STEP = 0.02f

/**
 * Uploads one chat attachment and sends its message (spec B2): ticket, streaming PUT from the staged
 * file, then `POST .../messages` with the bubble's own `clientId` and the finished upload's `mediaId`.
 * Both are kept, so a retry never double-sends and never uploads twice. Needs a connection; backs
 * off exponentially; gives up after [MessageOutbox.MAX_ATTEMPTS] starts, when the bubble shows
 * "Not sent. Tap to retry.".
 *
 * **Ordinary deferrable work — deliberately not expedited and not a foreground service** (2026-11-06,
 * to ship without Play's "Foreground service permissions" declaration and its demo video). The cost:
 * the OS may hold the upload until the app is foregrounded again, where the old `setForeground`
 * ("Sending media…", progress) carried it on with the screen off. Progress still reaches the chat
 * through [setProgress]. Putting it back means restoring the two manifest permissions AND answering
 * the Play declaration — see `context/android.md`.
 */
class MessageUploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val job = OutboxJob.from(inputData)
        val payloadJson = job?.let { OutboxStore.payload(applicationContext, it.clientId) }
        if (job == null || payloadJson == null) return failed("This message can't be sent.")
        val source = File(job.path)
        if (!source.isFile) return failed("Couldn't read that file.")
        val deps = EntryPointAccessors.fromApplication(applicationContext, OutboxEntryPoint::class.java)
        return lockFor(job.conversationId).withLock { deliver(job, payloadJson, source, deps) }
    }

    private suspend fun deliver(job: OutboxJob, payloadJson: String, source: File, deps: OutboxEntryPoint): Result {
        // The request carries the active account's token, so another account must never send this.
        if (deps.sessionManager().user?.id != job.accountId) {
            return if (runAttemptCount + 1 < MessageOutbox.MAX_ATTEMPTS) Result.retry() else failed("Switch back to that account to send this.")
        }
        val ctx = applicationContext
        val repo = deps.messageRepository()
        val memo = OutboxStore.mediaId(ctx, job.clientId)
        return try {
            val progress = MutableStateFlow(0f)
            val mediaId = coroutineScope {
                val reporter = launch {
                    var last = -1f
                    progress.collect { f ->
                        if (last < 0f || f - last >= REPORT_STEP || (f >= 1f && last < 1f)) {
                            last = f
                            setProgress(workDataOf(MessageOutbox.KEY_PROGRESS to f))
                        }
                    }
                }
                try {
                    memo ?: repo.uploadAttachment(
                        job.conversationId, job.kind, job.contentType, source.length(), job.name,
                        source.asRequestBody(job.contentType.toMediaType()).reporting { progress.value = it },
                    ).also { OutboxStore.putMediaId(ctx, job.clientId, it) }
                } finally {
                    reporter.cancel()
                }
            }
            val payload = MessageOutbox.json.decodeFromString(com.lokips.android.data.model.SendMessagePayload.serializer(), payloadJson)
                .copy(clientId = job.clientId, mediaIds = listOf(mediaId))
            val sent = repo.send(job.conversationId, payload)
            OutboxStore.forget(ctx, job.clientId)
            if (MessageOutbox.isStaged(ctx, source)) source.delete()
            try {
                deps.inboxStore().refresh()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // The inbox catches up on its own poll.
            }
            Result.success(workDataOf(MessageOutbox.KEY_MESSAGE_ID to sent.id))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (memo != null && (e is ApiError.Validation || (e is ApiError.Server && e.statusCode == 422))) {
                // The saved upload no longer works (expired, or already taken): upload afresh next time.
                OutboxStore.forgetMedia(ctx, job.clientId)
                if (runAttemptCount + 1 < MessageOutbox.MAX_ATTEMPTS) Result.retry() else failed(e.message)
            } else if (isTransient(e) && runAttemptCount + 1 < MessageOutbox.MAX_ATTEMPTS) {
                Result.retry()
            } else {
                failed(e.message)
            }
        }
    }

    /** Final: the staged file and payload stay, so "Tap to retry" can send once more from the chat. */
    private fun failed(reason: String?): Result =
        Result.failure(workDataOf(MessageOutbox.KEY_ERROR to (reason ?: "Send failed")))
}
