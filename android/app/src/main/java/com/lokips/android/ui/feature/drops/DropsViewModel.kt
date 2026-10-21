package com.lokips.android.ui.feature.drops

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.DropDto
import com.lokips.android.data.model.DropEventDto
import com.lokips.android.data.model.DropLikePayload
import com.lokips.android.data.model.DropReplyPayload
import com.lokips.android.data.model.DropSeenPayload
import com.lokips.android.data.remote.LokipsApi
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import okio.source
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Holds the Drops store for one account. MainScaffold asks for it keyed by the
 * user id (Activity-scoped, like the other per-account VMs), so an upload keeps
 * going after the Drops tab is left, and an account switch gets its own store.
 */
@HiltViewModel
class DropsViewModel @Inject constructor(
    private val repository: ApiDropsRepository,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    private var store: DropsStore? = null

    fun store(meId: String): DropsStore =
        store ?: DropsStore(
            meId = meId,
            repository = repository,
            scope = viewModelScope,
            prefs = context.getSharedPreferences("lokips_drops", Context.MODE_PRIVATE),
        ).also { store = it }
}

/** [DropsRepository] over `/api/v1/drops`. */
@Singleton
class ApiDropsRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
    @ApplicationContext private val context: Context,
) : DropsRepository {

    override suspend fun loadPeople(): List<DropPerson> = apiCall(json) { api.dropPeople() }.people.map { p ->
        DropPerson(
            id = p.id,
            name = p.name,
            handle = p.handle,
            avatarUri = p.avatar?.let { mediaUri(it) },
            segments = p.segments.map(::segment),
            unseen = p.unseen,
        )
    }

    override suspend fun loadEvents(): List<DropEvent> = apiCall(json) { api.dropEvents() }.events.map(::event)

    override suspend fun loadMine(): List<DropSegment> = apiCall(json) { api.myDrops() }.drops.map(::segment)

    override suspend fun createEvent(name: String, coverJpeg: ByteArray, location: String, hours: Int): DropEvent {
        val parts = listOf(
            MultipartBody.Part.createFormData("name", name),
            MultipartBody.Part.createFormData("location", location),
            MultipartBody.Part.createFormData("hours", hours.toString()),
            MultipartBody.Part.createFormData("file", "cover.jpg", coverJpeg.toRequestBody(JPEG)),
        )
        return event(apiCall(json) { api.createDropEvent(parts) }.event)
    }

    override suspend fun deleteEvent(id: String) {
        apiCall(json) { api.deleteDropEvent(id) }
    }

    override suspend fun postDrop(
        uri: Uri,
        kind: DropMediaKind,
        eventId: String?,
        stickers: List<DropSticker>,
        repliesOff: Boolean,
    ): List<DropSegment> {
        val resolver = context.contentResolver
        // Text parts before the file: the server validates them before storing any bytes.
        val parts = buildList {
            eventId?.let { add(MultipartBody.Part.createFormData("eventId", it)) }
            if (stickers.isNotEmpty()) add(MultipartBody.Part.createFormData("stickers", encodeStickers(stickers)))
            if (repliesOff) add(MultipartBody.Part.createFormData("repliesOff", "true"))
            val file = if (kind == DropMediaKind.PHOTO) {
                MultipartBody.Part.createFormData("file", "drop.jpg", streamed(uri, JPEG))
            } else {
                // The server can't read a video's length (no demuxer), so it splits on ours.
                durationSec(uri)?.let { add(MultipartBody.Part.createFormData("duration", it.toString())) }
                val mime = resolver.getType(uri) ?: "video/mp4"
                val ext = when (mime) {
                    "video/quicktime" -> "mov"
                    "video/webm" -> "webm"
                    else -> "mp4"
                }
                MultipartBody.Part.createFormData("file", "drop.$ext", streamed(uri, mime.toMediaTypeOrNull()))
            }
            add(file)
        }
        return apiCall(json) { api.postDrop(parts) }.drops.map(::segment)
    }

    override suspend fun deleteDrop(id: String, eventId: String?) {
        apiCall(json) { api.deleteDrop(id) }
    }

    override suspend fun sendReply(segmentId: String, text: String) {
        apiCall(json) { api.replyToDrop(segmentId, DropReplyPayload(text)) }
    }

    override suspend fun setLiked(segmentId: String, liked: Boolean) {
        apiCall(json) { api.likeDrop(segmentId, DropLikePayload(liked)) }
    }

    override suspend fun markSeen(ringId: String) {
        apiCall(json) { api.markDropsSeen(DropSeenPayload(ringId)) }
    }

    override suspend fun searchPeople(query: String): List<MentionHit> {
        val q = query.trim().removePrefix("@").trim()
        if (q.isEmpty()) return emptyList()
        return apiCall(json) { api.searchUsers(q, 20) }.users.map { user ->
            MentionHit(id = user.id, name = user.name, handle = user.username, avatarUri = user.avatar?.let { mediaUri(it) })
        }
    }

    override suspend fun viewers(segmentId: String): List<DropViewerEntry> =
        apiCall(json) { api.dropViewers(segmentId) }.viewers.map { v ->
            DropViewerEntry(id = v.id, name = v.name, handle = v.handle, avatarUri = v.avatar?.let { mediaUri(it) }, liked = v.liked)
        }

    /** Streams from the ContentResolver, so a 200 MB video is never held in memory. */
    private fun streamed(uri: Uri, type: okhttp3.MediaType?) = object : RequestBody() {
        override fun contentType() = type
        override fun writeTo(sink: BufferedSink) {
            context.contentResolver.openInputStream(uri)?.source()?.use { sink.writeAll(it) }
                ?: throw java.io.IOException("Couldn't read that file.")
        }
    }

    private suspend fun durationSec(uri: Uri): Double? = withContext(Dispatchers.IO) {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.div(1000.0)
        } catch (e: RuntimeException) {
            null
        } finally {
            retriever.release()
        }
    }

    private fun segment(d: DropDto) = DropSegment(
        id = d.id,
        kind = if (d.kind == "video") DropMediaKind.VIDEO else DropMediaKind.PHOTO,
        mediaUri = mediaUri(d.mediaUrl),
        startSec = d.startSec,
        endSec = d.endSec,
        postedAtEpochMs = d.postedAt,
        authorId = d.authorId,
        authorName = d.authorName,
        authorHandle = d.authorHandle,
        eventId = d.eventId,
        isMine = d.isMine,
        isLiked = d.isLiked,
        canReply = d.canReply,
        repliesOff = d.repliesOff,
        likeCount = d.likeCount,
        viewCount = d.viewCount,
        stickers = decodeStickers(d.stickers),
    )

    private fun event(e: DropEventDto) = DropEvent(
        id = e.id,
        name = e.name,
        coverUri = e.coverUrl?.let { mediaUri(it) },
        location = e.location,
        hours = e.hours,
        createdAtEpochMs = e.createdAt,
        ownerId = e.ownerId,
        segments = e.segments.map(::segment),
        unseen = e.unseen,
    )

    private companion object {
        val JPEG = "image/jpeg".toMediaTypeOrNull()
        val API = BuildConfig.API_BASE_URL.toHttpUrl()

        /** Production URLs are absolute; a dev server on local disk answers `/uploads/<id>`. */
        fun mediaUri(url: String): Uri = Uri.parse(API.resolve(url)?.toString() ?: url)
    }
}
