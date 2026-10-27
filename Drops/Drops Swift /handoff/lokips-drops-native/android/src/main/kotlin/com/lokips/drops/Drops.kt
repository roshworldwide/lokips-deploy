package com.lokips.drops

import android.net.Uri
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

enum class DropMediaKind { PHOTO, VIDEO }

data class DropSegment(
    val id: String,
    val kind: DropMediaKind,
    val mediaUri: Uri,
    val startSec: Double,
    val endSec: Double,
    val postedAtEpochMs: Long,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val eventId: String? = null,
    val isMine: Boolean = false,
)

data class DropPerson(
    val id: String,
    val name: String,
    val handle: String,
    val avatarUri: Uri?,
    val segments: List<DropSegment>,
    val unseen: Boolean,
)

data class DropEvent(
    val id: String,
    val name: String,
    val coverUri: Uri?,
    val location: String,
    val hours: Int,
    val createdAtEpochMs: Long,
    val ownerId: String,
    val segments: List<DropSegment>,
    val unseen: Boolean,
) {
    val dropCountLabel: String get() = if (segments.size == 1) "1 drop" else "${segments.size} drops"
}

val EVENT_HOURS = listOf(12, 18, 24, 36, 48)
const val VIDEO_CHUNK_SECONDS = 59.0
const val MAX_DROP_BYTES = 200L * 1024L * 1024L
const val PEOPLE_PAGE = 8

interface DropsRepository {
    suspend fun loadPeople(): List<DropPerson> = emptyList()
    suspend fun loadEvents(): List<DropEvent> = emptyList()
    suspend fun loadMine(): List<DropSegment> = emptyList()
    suspend fun createEvent(name: String, coverJpeg: ByteArray, location: String, hours: Int): DropEvent
    suspend fun deleteEvent(id: String)
    suspend fun postDrop(uri: Uri, kind: DropMediaKind, eventId: String?): List<DropSegment>
    suspend fun deleteDrop(id: String, eventId: String?)
    suspend fun sendReply(segmentId: String, text: String)
    suspend fun setLiked(segmentId: String, liked: Boolean)
    suspend fun markSeen(ringId: String)
}

class DropsStore(val meId: String, private val repository: DropsRepository) {
    private val _people = MutableStateFlow<List<DropPerson>>(emptyList())
    private val _events = MutableStateFlow<List<DropEvent>>(emptyList())
    private val _mine = MutableStateFlow<List<DropSegment>>(emptyList())
    val people: StateFlow<List<DropPerson>> = _people.asStateFlow()
    val events: StateFlow<List<DropEvent>> = _events.asStateFlow()
    val mine: StateFlow<List<DropSegment>> = _mine.asStateFlow()

    val orderedPeople: List<DropPerson> get() = _people.value.sortedByDescending { it.unseen }

    suspend fun refresh() {
        _people.value = runCatching { repository.loadPeople() }.getOrDefault(emptyList())
        _events.value = runCatching { repository.loadEvents() }.getOrDefault(emptyList())
        _mine.value = runCatching { repository.loadMine() }.getOrDefault(emptyList())
    }

    suspend fun createEvent(name: String, coverJpeg: ByteArray, location: String, hours: Int) {
        val created = repository.createEvent(name, coverJpeg, location, hours)
        _events.update { listOf(created) + it }
    }

    suspend fun deleteEvent(id: String) {
        repository.deleteEvent(id)
        _events.update { it.filterNot { event -> event.id == id } }
        _mine.update { it.filterNot { segment -> segment.eventId == id } }
    }

    suspend fun post(uri: Uri, kind: DropMediaKind, eventId: String?) {
        val posted = repository.postDrop(uri, kind, eventId)
        if (eventId != null) {
            _events.update { events ->
                events.map { event ->
                    if (event.id == eventId) event.copy(segments = event.segments + posted, unseen = true) else event
                }
            }
        }
        _mine.update { it + posted }
    }

    suspend fun deleteDrop(id: String, eventId: String?) {
        repository.deleteDrop(id, eventId)
        _mine.update { it.filterNot { segment -> segment.id == id } }
        if (eventId != null) {
            _events.update { events ->
                events.map { event ->
                    if (event.id == eventId) event.copy(segments = event.segments.filterNot { it.id == id }) else event
                }
            }
        }
    }

    suspend fun markSeen(ringId: String) {
        if (ringId.startsWith("event:")) {
            val id = ringId.removePrefix("event:")
            _events.update { events -> events.map { if (it.id == id) it.copy(unseen = false) else it } }
        } else {
            _people.update { people -> people.map { if (it.id == ringId) it.copy(unseen = false) else it } }
        }
        runCatching { repository.markSeen(ringId) }
    }
}
