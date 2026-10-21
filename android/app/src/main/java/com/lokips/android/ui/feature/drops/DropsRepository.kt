package com.lokips.android.ui.feature.drops

import android.net.Uri

/**
 * The only network boundary. Implement it with the Lokips API.
 * The screens never invent users, likes, events or photos.
 */
interface DropsRepository {
    suspend fun loadPeople(): List<DropPerson> = emptyList()
    suspend fun loadEvents(): List<DropEvent> = emptyList()
    suspend fun loadMine(): List<DropSegment> = emptyList()
    suspend fun createEvent(name: String, coverJpeg: ByteArray, location: String, hours: Int): DropEvent
    suspend fun deleteEvent(id: String)

    /**
     * Photos: a file:// Uri to a JPEG in the app cache, deleted after this returns.
     * Videos: the content:// Uri from the system photo picker. Read either with ContentResolver.
     * Videos longer than 59 seconds come back as several 59-second segments, all carrying
     * [stickers] and [repliesOff].
     */
    suspend fun postDrop(
        uri: Uri,
        kind: DropMediaKind,
        eventId: String?,
        stickers: List<DropSticker>,
        repliesOff: Boolean,
    ): List<DropSegment>

    suspend fun deleteDrop(id: String, eventId: String?)
    suspend fun sendReply(segmentId: String, text: String)
    suspend fun setLiked(segmentId: String, liked: Boolean)
    suspend fun markSeen(ringId: String)

    /** People the Mention sticker can name. */
    suspend fun searchPeople(query: String): List<MentionHit> = emptyList()

    /** Who saw your drop, newest first, and whether they liked it. Owner only. */
    suspend fun viewers(segmentId: String): List<DropViewerEntry> = emptyList()
}
