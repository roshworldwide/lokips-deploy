package com.lokips.android.ui.feature.drops

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.BuildConfig
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.DropDto
import com.lokips.android.data.model.DropEventDto
import com.lokips.android.data.model.DropLikePayload
import com.lokips.android.data.model.DropMentionPlacementPayload
import com.lokips.android.data.model.DropPostMetaPayload
import com.lokips.android.data.model.DropReplyPayload
import com.lokips.android.data.model.DropReportPayload
import com.lokips.android.data.model.DropResharePlacementPayload
import com.lokips.android.data.model.DropSeenPayload
import com.lokips.android.data.model.NormalizedRectDto
import com.lokips.android.data.remote.LokipsApi
import com.lokips.android.store.SessionManager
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
    private val sessionManager: SessionManager,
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
            isVerified = p.isVerified,
            tier = p.plan,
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
        meta: DropPostMeta?,
        photoSeconds: Int?,
    ): List<DropSegment> {
        val resolver = context.contentResolver
        // The server can't decode media, so the dominant colour (both kinds) and a video's
        // poster are worked out here, off the main thread. Either may come back null.
        val probe = probeDropMedia(context, uri, kind)
        // Text parts before the file: the server validates them before storing any bytes.
        val parts = buildList {
            eventId?.let { add(MultipartBody.Part.createFormData("eventId", it)) }
            if (stickers.isNotEmpty()) add(MultipartBody.Part.createFormData("stickers", encodeStickers(stickers)))
            if (repliesOff) add(MultipartBody.Part.createFormData("repliesOff", "true"))
            // Item 3, C1. Omitted entirely when a drop names nobody and carries
            // nothing, which is the common case.
            if (meta != null && !meta.isEmpty) {
                add(MultipartBody.Part.createFormData("meta", json.encodeToString(DropPostMetaPayload.serializer(), metaPayload(meta))))
            }
            probe.colorHex?.let { add(MultipartBody.Part.createFormData("color", it)) }
            val file = if (kind == DropMediaKind.PHOTO) {
                photoSeconds?.let { add(MultipartBody.Part.createFormData("duration", it.toString())) }
                MultipartBody.Part.createFormData("file", "drop.jpg", streamed(uri, JPEG))
            } else {
                // The server can't read a video's length (no demuxer), so it splits on ours.
                durationSec(uri)?.let { add(MultipartBody.Part.createFormData("duration", it.toString())) }
                // A TEXT part (base64 JPEG), not a file part: the server reads one file part only.
                probe.posterBase64?.let { add(MultipartBody.Part.createFormData("poster", it)) }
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

    /** What the server last said about each author, from `authorFollowState` on segments (a pending request shows here). */
    private val serverFollow = java.util.concurrent.ConcurrentHashMap<String, DropFollowState>()

    override fun followState(userId: String): DropFollowState? = sessionManager.user?.let { me ->
        if (userId in me.followingList) DropFollowState.FOLLOWING else serverFollow[userId] ?: DropFollowState.NONE
    }

    /** The same `/follows/:id` calls the profile's Follow button makes, then the session's lists catch up. */
    override suspend fun setFollowing(userId: String, follow: Boolean): DropFollowState {
        val answer = apiCall(json) { if (follow) api.follow(userId) else api.unfollow(userId) }
        sessionManager.refreshMe(silently = true)
        return when {
            answer.isFollowing -> DropFollowState.FOLLOWING
            answer.pending -> DropFollowState.REQUESTED
            else -> DropFollowState.NONE
        }.also { serverFollow[userId] = it }
    }

    override suspend fun report(segmentId: String, clientReportId: String, reason: String, details: String?, eventId: String?): DropReportOutcome =
        try {
            val answer = apiCall(json) { api.reportDrop(segmentId, DropReportPayload(clientReportId, reason, details, eventId)) }
            DropReportOutcome.Sent(answer.alreadyReported, answer.hiddenSegmentIds.ifEmpty { listOf(segmentId) })
        } catch (e: ApiError) {
            when (e) {
                is ApiError.NotFound -> DropReportOutcome.Gone
                is ApiError.Network -> DropReportOutcome.Failed("Couldn't send your report. Check your connection and try again.", kind = "offline")
                is ApiError.RateLimited -> DropReportOutcome.Failed("You've sent a lot of reports. Try again later.", kind = "rate_limited")
                else -> DropReportOutcome.Failed("Something went wrong. Try again.")
            }
        }

    override suspend fun viewers(segmentId: String): List<DropViewerEntry> =
        apiCall(json) { api.dropViewers(segmentId) }.viewers.map { v ->
            DropViewerEntry(id = v.id, name = v.name, handle = v.handle, avatarUri = v.avatar?.let { mediaUri(it) }, liked = v.liked, isVerified = v.isVerified, tier = v.plan)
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

    /**
     * Item 3, A2.1. A blank query is the pre-typing list; `mentionAllowed` and
     * block-hiding happen server-side, which is why this no longer borrows
     * `users/search`.
     */
    override suspend fun searchPeople(query: String): List<MentionHit> {
        val q = query.trim().removePrefix("@").trim()
        val people = apiCall(json) { api.dropMentionSuggestions(q.ifEmpty { null }) }.people
        return people.map { p ->
            MentionHit(
                id = p.id,
                name = p.name.ifEmpty { p.handle },
                handle = p.handle,
                // Already absolute — the route says "the app loads them as given".
                avatarUri = p.avatarUrl?.let(Uri::parse),
            )
        }
    }

    /** Null on 404: the account has nothing this viewer may see, so no ring. */
    override suspend fun loadPerson(userId: String): DropPerson? =
        try {
            val p = apiCall(json) { api.dropPerson(userId) }.person
            DropPerson(
                id = p.id,
                name = p.name,
                handle = p.handle,
                avatarUri = p.avatar?.let { mediaUri(it) },
                segments = p.segments.map(::segment),
                unseen = p.unseen,
                isVerified = p.isVerified,
                tier = p.plan,
            )
        } catch (e: ApiError.NotFound) {
            null
        }

    override suspend fun loadDrop(id: String): DropLookup? =
        try {
            val answer = apiCall(json) { api.dropById(id) }
            DropLookup(
                segment = segment(answer.drop),
                person = answer.person?.let { p ->
                    DropPerson(
                        id = p.id,
                        name = p.name,
                        handle = p.handle,
                        avatarUri = p.avatar?.let { mediaUri(it) },
                        segments = p.segments.map(::segment),
                        unseen = p.unseen,
                        isVerified = p.isVerified,
                        tier = p.plan,
                    )
                },
                event = answer.event?.let(::event),
                available = answer.available,
                canReshare = answer.canReshare,
            )
        } catch (e: ApiError.NotFound) {
            null
        }

    private fun metaPayload(meta: DropPostMeta) = DropPostMetaPayload(
        mentions = meta.mentions.map {
            DropMentionPlacementPayload(it.userId, it.x, it.y, it.scale, it.rotation)
        },
        reshare = meta.reshare?.let {
            DropResharePlacementPayload(
                dropId = it.dropId,
                rect = NormalizedRectDto(it.rect.x, it.rect.y, it.rect.w, it.rect.h),
                rotation = it.rotation,
            )
        },
    )

    private fun segment(d: DropDto) = DropSegment(
        id = d.id,
        kind = if (d.kind == "video") DropMediaKind.VIDEO else DropMediaKind.PHOTO,
        mediaUri = mediaUri(d.mediaUrl),
        startSec = d.startSec,
        endSec = d.endSec,
        postedAtEpochMs = d.postedAt,
        authorId = d.authorId.also { id ->
            when (d.authorFollowState) {
                "requested" -> serverFollow[id] = DropFollowState.REQUESTED
                "none", "following" -> serverFollow.remove(id)
            }
        },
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
        authorIsVerified = d.authorIsVerified,
        authorTier = d.authorPlan,
        mentions = d.mentions.map { m ->
            DropMention(
                userId = m.userId,
                handle = m.handle,
                name = m.name,
                // Mention avatars come back absolute; only a drop's own
                // mediaUrl may be relative on a dev server.
                avatarUri = m.avatarUrl,
                x = m.x,
                y = m.y,
                scale = m.scale,
                rotation = m.rotation,
            )
        },
        reshare = d.reshare?.let { r ->
            DropReshare(
                dropId = r.dropId,
                authorId = r.authorId,
                handle = r.handle,
                name = r.name,
                avatarUri = r.avatarUrl,
                rect = NormalizedRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h),
                rotation = r.rotation,
            )
        },
        color = d.color,
        // Resolved like mediaUrl (a dev server answers a relative path); Coil and the reshare composer load it as a string.
        posterUri = d.posterUrl?.let { mediaUri(it).toString() },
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
