package com.lokips.android.ui.feature.drops

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * State for the Drops screen. Pass a scope that outlives the screen (a ViewModel's
 * viewModelScope) so uploads keep going after the composer closes. [prefs] keeps
 * what must survive a restart — keyed by [meId], since caches are per account.
 */
class DropsStore(
    val meId: String,
    private val repository: DropsRepository,
    private val scope: CoroutineScope,
    private val prefs: SharedPreferences,
) {
    private val _people = MutableStateFlow<List<DropPerson>>(emptyList())
    private val _events = MutableStateFlow<List<DropEvent>>(emptyList())
    private val _mine = MutableStateFlow<List<DropSegment>>(emptyList())
    private val _mineSeenAt = MutableStateFlow(prefs.getLong("mineSeenAt:$meId", 0L))
    private val _viewed = MutableStateFlow<Set<String>>(emptySet())
    private val _notice = MutableStateFlow<String?>(null)
    private val _upload = MutableStateFlow<DropUpload?>(null)

    val people: StateFlow<List<DropPerson>> = _people.asStateFlow()
    val events: StateFlow<List<DropEvent>> = _events.asStateFlow()
    val mine: StateFlow<List<DropSegment>> = _mine.asStateFlow()

    /**
     * The newest of your own drops you have watched (server time). "Your drop" is
     * blue while one is newer — only you watching it clears that, never someone
     * else's view — and it survives a restart.
     */
    val mineSeenAt: StateFlow<Long> = _mineSeenAt.asStateFlow()

    /** Rings opened since the app started — see [eventFresh]. */
    val viewed: StateFlow<Set<String>> = _viewed.asStateFlow()

    /** Short confirmation such as "Your drop is up.". The screen clears it after a moment. */
    val notice: StateFlow<String?> = _notice.asStateFlow()
    val upload: StateFlow<DropUpload?> = _upload.asStateFlow()

    /** The media page's library-access card: asked once, then remembered. Null until answered. */
    var mediaAccess: MediaAccess?
        get() = prefs.getString("mediaAccess:$meId", null)?.let { name -> MediaAccess.entries.firstOrNull { it.name == name } }
        set(value) = prefs.edit().putString("mediaAccess:$meId", value?.name).apply()

    enum class MediaAccess { FULL, LIMITED, DENIED }

    /** "Your media": what was picked or shot for drops, newest first, kept between visits. */
    val library: List<Uri>
        get() = prefs.getString("library:$meId", null)?.split('\n')?.filter { it.isNotBlank() }?.map(Uri::parse).orEmpty()

    /**
     * Saves [uris] as the library, newest first, at most [DropRules.LIBRARY_MAX].
     * The photo picker's read grant ends with the app process unless it is taken
     * as persistable, so a new pick takes it and a dropped one gives it back.
     * (The camera's own FileProvider files need no grant; that call just fails.)
     */
    fun keepLibrary(context: Context, uris: List<Uri>) {
        val resolver = context.contentResolver
        val before = library.toSet()
        val kept = uris.distinct().take(DropRules.LIBRARY_MAX)
        val flag = Intent.FLAG_GRANT_READ_URI_PERMISSION
        kept.filter { it !in before }.forEach { runCatching { resolver.takePersistableUriPermission(it, flag) } }
        (before - kept.toSet()).forEach { runCatching { resolver.releasePersistableUriPermission(it, flag) } }
        prefs.edit().putString("library:$meId", kept.joinToString("\n")).apply()
    }

    fun event(id: String): DropEvent? = _events.value.firstOrNull { it.id == id }

    /**
     * An event's ring is blue while someone else's drop in it is unwatched (the
     * server's `unseen`), and — for an event with none of those yet, like one you
     * just made — until you open it.
     */
    fun eventFresh(event: DropEvent, viewed: Set<String>): Boolean =
        event.unseen || (event.segments.none { !it.isMine } && "event:${event.id}" !in viewed)

    fun clearNotice() {
        _notice.value = null
    }

    suspend fun refresh() {
        _people.value = attempt { repository.loadPeople() } ?: emptyList()
        _events.value = attempt { repository.loadEvents() } ?: emptyList()
        _mine.value = attempt { repository.loadMine() } ?: emptyList()
    }

    /** Throws if the API refuses, so the create screen can show an error. */
    suspend fun createEvent(name: String, coverJpeg: ByteArray, location: String, hours: Int): DropEvent {
        val created = repository.createEvent(name, coverJpeg, location, hours)
        _events.update { listOf(created) + it }
        _notice.value = "${created.name} is live."
        return created
    }

    suspend fun deleteEvent(id: String) {
        attempt { repository.deleteEvent(id) }
        _events.update { events -> events.filterNot { it.id == id } }
        _mine.update { mine -> mine.filterNot { it.eventId == id } }
        _notice.value = "Event removed."
    }

    /**
     * Starts the upload and returns at once; [upload] drives the banner. Items go
     * up one after another. Photos are converted to JPEG first (same as iOS);
     * videos go up as picked.
     */
    fun post(context: Context, drafts: List<DropDraft>, eventId: String?, repliesOff: Boolean) {
        if (drafts.isEmpty()) return
        val app = context.applicationContext
        scope.launch {
            _upload.value = DropUpload(
                label = if (eventId == null) "Uploading your drop" else "Uploading to the event",
                preview = drafts.first().media.uri,
            )
            val posted = mutableListOf<DropSegment>()
            try {
                for (draft in drafts) {
                    posted += postOne(app, draft, eventId, repliesOff)
                }
                _notice.value = when {
                    eventId != null -> "Dropped in the event."
                    posted.size > 1 -> "Posted ${posted.size} drops."
                    else -> "Your drop is up."
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _notice.value = if (posted.isEmpty()) "Upload failed. Try again." else "Some drops didn't upload. Try again."
            } finally {
                if (posted.isNotEmpty()) {
                    if (eventId != null) {
                        _events.update { events ->
                            events.map { event -> if (event.id == eventId) event.copy(segments = event.segments + posted) else event }
                        }
                        _viewed.update { it - "event:$eventId" }
                    }
                    _mine.update { it + posted }
                }
                _upload.value = null
            }
        }
    }

    private suspend fun postOne(app: Context, draft: DropDraft, eventId: String?, repliesOff: Boolean): List<DropSegment> {
        val media = draft.media
        if (media.kind == DropMediaKind.VIDEO) {
            return repository.postDrop(media.uri, media.kind, eventId, draft.stickers, repliesOff)
        }
        val file = File(app.cacheDir, "drop-${System.nanoTime()}.jpg")
        try {
            val jpeg = readJpeg(app, media.uri, maxSide = 2160)
            withContext(Dispatchers.IO) { file.writeBytes(jpeg) }
            return repository.postDrop(Uri.fromFile(file), media.kind, eventId, draft.stickers, repliesOff)
        } finally {
            file.delete()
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
            _notice.value = "Drop removed."
        }
    }

    fun sendReply(segmentId: String, text: String) {
        scope.launch {
            if (attempt { repository.sendReply(segmentId, text) } == null) {
                _notice.value = "Reply not sent. Try again."
            }
        }
    }

    /**
     * The heart lives on the segment in the store, not in the viewer, so it is
     * still filled when the drop is opened again. Undone if the server refuses.
     */
    fun setLiked(segmentId: String, liked: Boolean) {
        patchSegment(segmentId) { it.copy(isLiked = liked) }
        scope.launch {
            if (attempt { repository.setLiked(segmentId, liked) } == null) patchSegment(segmentId) { it.copy(isLiked = !liked) }
        }
    }

    private fun patchSegment(id: String, change: (DropSegment) -> DropSegment) {
        fun List<DropSegment>.patched() = map { if (it.id == id) change(it) else it }
        _people.update { people -> people.map { it.copy(segments = it.segments.patched()) } }
        _events.update { events -> events.map { it.copy(segments = it.segments.patched()) } }
    }

    /** Your drop's viewers, or null if they couldn't be loaded. */
    suspend fun viewers(segmentId: String): List<DropViewerEntry>? = attempt { repository.viewers(segmentId) }

    fun markSeen(ringId: String) {
        _viewed.update { it + ringId }
        if (ringId == "me") {
            val upTo = _mine.value.maxOfOrNull { it.postedAtEpochMs } ?: return
            if (upTo > _mineSeenAt.value) {
                _mineSeenAt.value = upTo
                prefs.edit().putLong("mineSeenAt:$meId", upTo).apply()
            }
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

    suspend fun searchPeople(query: String): List<MentionHit> = attempt { repository.searchPeople(query) } ?: emptyList()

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
