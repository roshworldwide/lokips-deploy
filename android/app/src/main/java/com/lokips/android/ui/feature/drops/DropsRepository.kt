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
        /**
         * Item 3, C1: who the drop names, and the drop it carries. Defaulted to
         * null so every existing caller is unchanged, and omitted from the
         * request entirely when there is nothing in it.
         */
        meta: DropPostMeta? = null,
        /** Item 14: how long a photo stays up (15, 30, 45 or 60). Ignored for video, which keeps its own length. */
        photoSeconds: Int? = null,
    ): List<DropSegment>

    suspend fun deleteDrop(id: String, eventId: String?)
    suspend fun sendReply(segmentId: String, text: String)
    suspend fun setLiked(segmentId: String, liked: Boolean)
    suspend fun markSeen(ringId: String)

    /**
     * People the Mention sticker can name (item 3, A2.1). A blank [query] is the
     * pre-typing list — people the viewer follows, newest-followed first.
     *
     * This goes through `/drops/mention-suggestions`, not the generic people
     * search: only that route applies the recipient's `mentions.who` setting and
     * hides blocks in either direction.
     */
    suspend fun searchPeople(query: String): List<MentionHit> = emptyList()

    /**
     * Item 3, C1: one account's live drops, for the ring on their profile.
     * **Null when there is nothing to show** (the route answers 404), which is
     * the signal to draw no ring rather than an error.
     */
    suspend fun loadPerson(userId: String): DropPerson? = null

    /**
     * Item 3, C1: one drop with its context, for a `drop_mention` card or
     * notification. Null when it cannot be read at all.
     */
    suspend fun loadDrop(id: String): DropLookup? = null

    /** Who saw your drop, newest first, and whether they liked it. Owner only. */
    suspend fun viewers(segmentId: String): List<DropViewerEntry> = emptyList()

    /** The viewer's relationship to [userId] as the app knows it now, or null when it can't tell. */
    fun followState(userId: String): DropFollowState? = null

    /** The app's own follow / unfollow (which also cancels a pending request); the state the server answers. */
    suspend fun setFollowing(userId: String, follow: Boolean): DropFollowState = DropFollowState.NONE

    /** Item 9, C2. Never throws: a failure comes back as [DropReportOutcome.Failed] with A4.3's copy. */
    suspend fun report(segmentId: String, clientReportId: String, reason: String, details: String?, eventId: String?): DropReportOutcome =
        DropReportOutcome.Failed("Something went wrong. Try again.")
}
