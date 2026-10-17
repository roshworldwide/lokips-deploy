package com.lokips.android.ui.feature.drops

import android.content.Context
import android.net.Uri
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * State for the Drops screen. Pass a scope that outlives the screen (a ViewModel's
 * viewModelScope) so uploads keep going after the composer closes.
 */
class DropsStore(
    val meId: String,
    private val repository: DropsRepository,
    private val scope: CoroutineScope,
) {
    private val _people = MutableStateFlow<List<DropPerson>>(emptyList())
    private val _events = MutableStateFlow<List<DropEvent>>(emptyList())
    private val _mine = MutableStateFlow<List<DropSegment>>(emptyList())
    private val _mineUnseen = MutableStateFlow(false)
    private val _notice = MutableStateFlow<String?>(null)
    private val _uploadingLabel = MutableStateFlow<String?>(null)

    val people: StateFlow<List<DropPerson>> = _people.asStateFlow()
    val events: StateFlow<List<DropEvent>> = _events.asStateFlow()
    val mine: StateFlow<List<DropSegment>> = _mine.asStateFlow()

    /** Blue ring on "Your drop" until the user watches it. A new post turns it blue again. */
    val mineUnseen: StateFlow<Boolean> = _mineUnseen.asStateFlow()

    /** Short confirmation such as "Your drop is up.". The screen clears it after a moment. */
    val notice: StateFlow<String?> = _notice.asStateFlow()
    val uploadingLabel: StateFlow<String?> = _uploadingLabel.asStateFlow()

    fun event(id: String): DropEvent? = _events.value.firstOrNull { it.id == id }

    fun clearNotice() {
        _notice.value = null
    }

    suspend fun refresh() {
        _people.value = attempt { repository.loadPeople() } ?: emptyList()
        _events.value = attempt { repository.loadEvents() } ?: emptyList()
        _mine.value = attempt { repository.loadMine() } ?: emptyList()
    }

    /** Throws if the API refuses, so the create sheet can show an error. */
    suspend fun createEvent(name: String, coverJpeg: ByteArray, location: String, hours: Int): DropEvent {
        val created = repository.createEvent(name, coverJpeg, location, hours)
        _events.update { listOf(created) + it }
        return created
    }

    suspend fun deleteEvent(id: String) {
        attempt { repository.deleteEvent(id) }
        _events.update { events -> events.filterNot { it.id == id } }
        _mine.update { mine -> mine.filterNot { it.eventId == id } }
        _notice.value = "Event removed."
    }

    /**
     * Starts the upload and returns at once. Progress shows through [uploadingLabel].
     * Photos are converted to JPEG first (same as iOS); videos go up as picked.
     */
    fun post(context: Context, uri: Uri, kind: DropMediaKind, eventId: String?) {
        val app = context.applicationContext
        scope.launch {
            _uploadingLabel.value = if (eventId == null) "Uploading your drop" else "Uploading to the event"
            var temp: File? = null
            try {
                val upload = if (kind == DropMediaKind.PHOTO) {
                    val file = File(app.cacheDir, "drop-${System.nanoTime()}.jpg")
                    temp = file
                    val jpeg = readJpeg(app, uri, maxSide = 2160)
                    withContext(Dispatchers.IO) { file.writeBytes(jpeg) }
                    Uri.fromFile(file)
                } else {
                    uri
                }
                val posted = repository.postDrop(upload, kind, eventId)
                if (eventId != null) {
                    _events.update { events ->
                        events.map { event ->
                            if (event.id == eventId) event.copy(segments = event.segments + posted, unseen = true) else event
                        }
                    }
                }
                _mine.update { it + posted }
                _mineUnseen.value = true
                _notice.value = if (eventId == null) "Your drop is up." else "Dropped in the event."
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _notice.value = "Upload failed. Try again."
            } finally {
                _uploadingLabel.value = null
                temp?.delete()
            }
        }
    }

    /** Deletes in the store's scope, so closing the viewer does not cancel the request. */
    fun deleteDropInBackground(id: String, eventId: String?) {
        scope.launch { deleteDrop(id, eventId) }
    }

    suspend fun deleteDrop(id: String, eventId: String?) {
        attempt { repository.deleteDrop(id, eventId) }
        _mine.update { mine -> mine.filterNot { it.id == id } }
        if (eventId != null) {
            _events.update { events ->
                events.map { event ->
                    if (event.id == eventId) event.copy(segments = event.segments.filterNot { it.id == id }) else event
                }
            }
        }
    }

    fun sendReply(segmentId: String, text: String) {
        scope.launch {
            if (attempt { repository.sendReply(segmentId, text) } == null) {
                _notice.value = "Reply not sent. Try again."
            }
        }
    }

    fun setLiked(segmentId: String, liked: Boolean) {
        scope.launch { attempt { repository.setLiked(segmentId, liked) } }
    }

    fun markSeen(ringId: String) {
        if (ringId == "me") {
            _mineUnseen.value = false
            return
        }
        if (ringId.startsWith("event:")) {
            val id = ringId.removePrefix("event:")
            _events.update { events -> events.map { if (it.id == id) it.copy(unseen = false) else it } }
        } else {
            _people.update { people -> people.map { if (it.id == ringId) it.copy(unseen = false) else it } }
        }
        scope.launch { attempt { repository.markSeen(ringId) } }
    }

    /** Runs [block]; returns null if it failed. Cancellation is never swallowed. */
    private suspend fun <T> attempt(block: suspend () -> T): T? =
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
}
