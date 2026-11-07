package com.lokips.android.work

import androidx.work.WorkInfo
import com.lokips.android.core.network.ApiError
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/** What the chat shows for an upload WorkManager is carrying, and when it is worth trying again. */
class MessageOutboxTest {
    @Test fun runningShowsTheRing() {
        assertEquals(OutboxState.Uploading(0.4f), outboxState(WorkInfo.State.RUNNING, 0, 0.4f, null, null))
        assertEquals(OutboxState.Uploading(1f), outboxState(WorkInfo.State.RUNNING, 0, 7f, null, null))
    }

    @Test fun queuedBeforeAnyAttemptIsJustWaiting() {
        assertEquals(OutboxState.Waiting, outboxState(WorkInfo.State.ENQUEUED, 0, 0f, null, null))
        assertEquals(OutboxState.Waiting, outboxState(null, 0, 0f, null, null))
        assertEquals(OutboxState.Waiting, outboxState(WorkInfo.State.BLOCKED, 0, 0f, null, null))
    }

    // E15: airplane mode mid-upload reads "Not sent. Tap to retry." while WorkManager keeps trying.
    @Test fun queuedAgainAfterAnAttemptIsRetrying() {
        assertEquals(OutboxState.Retrying, outboxState(WorkInfo.State.ENQUEUED, 1, 0f, null, null))
        assertFalse(OutboxState.Retrying.isFinal)
    }

    @Test fun doneAndGivenUpAreFinal() {
        val sent = outboxState(WorkInfo.State.SUCCEEDED, 1, 1f, "m1", null)
        assertEquals(OutboxState.Sent("m1"), sent)
        assertTrue(sent.isFinal)
        val failed = outboxState(WorkInfo.State.FAILED, 4, 0f, null, "Files can be up to 100 MB.")
        assertEquals(OutboxState.Failed("Files can be up to 100 MB."), failed)
        assertTrue(failed.isFinal)
        assertFalse(OutboxState.Waiting.isFinal)
        assertFalse(OutboxState.Uploading(0.5f).isFinal)
    }

    @Test fun onlyTroubleThatMayPassIsRetried() {
        assertTrue(isTransient(ApiError.Network(IOException("offline"))))
        assertTrue(isTransient(ApiError.RateLimited(5)))
        assertTrue(isTransient(ApiError.Server(503, "down", null)))
        assertTrue(isTransient(IOException("reset")))
        // A refusal will not change by asking again.
        assertFalse(isTransient(ApiError.Server(422, "One of the attachments can't be used.", null)))
        assertFalse(isTransient(ApiError.Forbidden("This account is not accepting messages.")))
        assertFalse(isTransient(ApiError.Unauthorized))
        assertFalse(isTransient(IllegalStateException("bug")))
    }

    @Test fun aSavedUploadIsReusedOnlyWhileTheServerStillHoldsIt() {
        val ttl = OutboxStore.MEDIA_TTL_MS
        assertEquals("med_1", parseMediaMemo("med_1|1000", 1005L))
        assertEquals("med_1", parseMediaMemo("med_1|1000", 1000 + ttl))
        // Older than half the server's 24 h, malformed, or from the future: upload again.
        assertNull(parseMediaMemo("med_1|1000", 1000 + ttl + 1))
        assertNull(parseMediaMemo("med_1|1000", 10))
        assertNull(parseMediaMemo("med_1", 1000))
        assertNull(parseMediaMemo("|1000", 1000))
        assertNull(parseMediaMemo("med_1|soon", 1000))
        assertNull(parseMediaMemo(null, 1000))
    }

    @Test fun theUniqueNameIsTheClientId() {
        // A retry replaces the job of the same message, never adds a second; cancel finds it by the same name.
        assertEquals("message-outbox-abc", MessageOutbox.uniqueName("abc"))
    }
}
