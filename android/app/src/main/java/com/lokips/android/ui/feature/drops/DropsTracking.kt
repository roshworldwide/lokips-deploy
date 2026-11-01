package com.lokips.android.ui.feature.drops

import com.lokips.android.core.analytics.Analytics
import com.lokips.android.core.network.ApiError
import java.io.IOException
import java.net.SocketTimeoutException
import kotlin.math.roundToLong

/**
 * Every Drops event the app sends, in one place, so each name and property can be
 * checked against `backend/src/lib/analytics/catalogue.ts` (section 7.4 of the Event
 * Tracking v3 spec, handoff items 3 and 9) without hunting through the screens.
 *
 * Rules, from the catalogue's header: client events only (the server emits the writes),
 * ids, counts and enums only, never a name, a handle, a caption, a reply or a report's
 * details. `Analytics.track` never throws.
 */
/**
 * How the next visit to the Drops tab began. A caller that opens Drops for a reason other than the
 * bottom bar sets [source] just before it navigates; the screen reads it once and it goes back to
 * `tab`. A process-level value, not navigation state: it only labels an analytics event.
 */
object DropsEntry {
    @Volatile
    private var source: String = "tab"

    fun markNext(value: String) {
        source = value
    }

    internal fun consume(): String = source.also { source = "tab" }
}

internal object DropsTracking {

    // --- the tab ---

    /**
     * [source] is `tab`, `notification`, `deep_link` or `profile`. Defaults to whatever the
     * code that navigated here said through [DropsEntry], else `tab`.
     */
    fun tabOpened(source: String = DropsEntry.consume()) = Analytics.track("drops_tab_opened", "source" to source)

    fun tabClosed(openedAtMs: Long) =
        Analytics.track("drops_closed", "duration_sec" to (System.currentTimeMillis() - openedAtMs) / 1000.0)

    fun peopleExpanded(hidden: Int) = Analytics.track("drops_people_expanded", "hidden_count" to hidden)

    // --- the composer ---

    fun composerOpened(eventId: String?) = Analytics.track(
        "drop_composer_opened",
        "entry" to if (eventId == null) "new_drop" else "drop_in_event",
        "drop_event_id" to eventId,
    )

    fun mediaSelected(kind: DropMediaKind, sizeBytes: Long?) =
        Analytics.track("drop_media_selected", "kind" to kindName(kind), "size_mb" to megabytes(sizeBytes))

    /** [reason] is `over_200mb` or `unreadable`. */
    fun mediaRejected(reason: String) = Analytics.track("drop_media_rejected", "reason" to reason)

    fun uploadFailed(kind: DropMediaKind, error: Exception, sizeBytes: Long?) = Analytics.track(
        "drop_upload_failed",
        "kind" to kindName(kind),
        "reason" to uploadFailureReason(error),
        "size_mb" to megabytes(sizeBytes),
    )

    fun eventCreateFailed() = Analytics.track("drop_event_create_failed", "reason" to "server")

    // --- events (the search sheet) ---

    fun eventSearchSubmitted(queryLength: Int, results: Int, fromSuggestion: Boolean) = Analytics.track(
        "drop_event_search_submitted",
        "query_len" to queryLength,
        "results_count" to results,
        "from_suggestion" to fromSuggestion,
    )

    fun eventSearchCleared() = Analytics.track("drop_event_search_cleared")

    // --- the viewer ---

    fun ringOpened(route: ViewerRoute, meId: String, wasUnseen: Boolean, segmentCount: Int, source: String) = Analytics.track(
        "drop_ring_opened",
        "ring_type" to ringType(route),
        "ring_id" to ringId(route, meId),
        "was_unseen" to wasUnseen,
        "segment_count" to segmentCount,
        "source" to source,
    )

    fun eventOpened(event: DropEvent, isOwner: Boolean, source: String) = Analytics.track(
        "drop_event_opened",
        "drop_event_id" to event.id,
        "source" to source,
        "drop_count" to event.segments.size,
        "is_owner" to isOwner,
    )

    /** [from] is `header` (the Drop in pill) or `empty_state`. */
    fun dropInTapped(eventId: String, from: String) =
        Analytics.track("drop_event_drop_in_tapped", "drop_event_id" to eventId, "from" to from)

    /**
     * One call per drop shown, when it stops being shown. [exit] says why: `completed`, `tap_next`,
     * `tap_back`, `swipe`, `close`, `report` or `other`; [position] is its index in the ring.
     */
    fun viewed(segment: DropSegment, route: ViewerRoute, position: Int, watchMs: Long, completed: Boolean, exit: String) = Analytics.track(
        "drop_viewed",
        "drop_id" to segment.id,
        "author_id" to segment.authorId,
        "ring_type" to ringType(route),
        "drop_event_id" to segment.eventId,
        "kind" to kindName(segment.kind),
        "watch_ms" to watchMs,
        "completed" to completed,
        "exit" to exit,
        "position" to position,
    )

    /** The profile chip over a tapped mention pill or reshared card (A2.5). */
    fun tagChipShown(dropId: String, reshare: Boolean) =
        Analytics.track("drop_tag_chip_shown", "drop_id" to dropId, "target" to if (reshare) "reshare" else "mention")

    /** [source] is `drop_options` (the sheet's View profile) or `drop_tag` (the chip). */
    fun profileViewed(userId: String, self: Boolean, source: String) =
        Analytics.track("profile_viewed", "self" to self, "viewed_user_id" to userId, "source" to source)

    fun profilePhotoViewed(userId: String, self: Boolean) =
        Analytics.track("profile_photo_viewed", "self" to self, "viewed_user_id" to userId)

    // --- the ... sheet and the report flow ---

    fun optionsOpened(segment: DropSegment, inEvent: Boolean) =
        Analytics.track("drop_options_opened", "drop_id" to segment.id, "in_event" to inEvent, "own_drop" to segment.isMine)

    fun optionsAction(dropId: String, option: DropOption, follow: DropFollowState?) =
        Analytics.track("drop_options_action", "drop_id" to dropId, "action" to optionAction(option, follow))

    fun reportStarted(dropId: String, inEvent: Boolean) =
        Analytics.track("drop_report_started", "drop_id" to dropId, "in_event" to inEvent)

    fun reportReasonSelected(dropId: String, reason: DropReportReason) =
        Analytics.track("drop_report_reason_selected", "drop_id" to dropId, "reason" to reason.code)

    /** Never the details text, only whether there was any. */
    fun reportAbandoned(dropId: String, atDetails: Boolean, hadDetails: Boolean) = Analytics.track(
        "drop_report_abandoned",
        "drop_id" to dropId,
        "step" to if (atDetails) "details" else "reason",
        "had_details" to hadDetails,
    )

    /** [error] is `offline`, `rate_limited` or `server`. */
    fun reportFailed(dropId: String, error: String) = Analytics.track("drop_report_failed", "drop_id" to dropId, "error" to error)

    // --- reshare ("Add to your drop") ---

    fun reshareStarted(dropId: String) = Analytics.track("drop_reshare_started", "drop_id" to dropId)

    fun reshareDiscarded(dropId: String, edited: Boolean) =
        Analytics.track("drop_reshare_discarded", "drop_id" to dropId, "edited" to edited)

    // --- pure pieces, unit-tested ---

    internal fun ringType(route: ViewerRoute): String = when (route) {
        ViewerRoute.Mine -> "mine"
        is ViewerRoute.Person -> "person"
        is ViewerRoute.Event -> "event"
    }

    internal fun ringId(route: ViewerRoute, meId: String): String = when (route) {
        ViewerRoute.Mine -> meId
        is ViewerRoute.Person -> route.id
        is ViewerRoute.Event -> route.id
    }

    internal fun kindName(kind: DropMediaKind): String = if (kind == DropMediaKind.VIDEO) "video" else "photo"

    /** The catalogue's `size_mb`: megabytes to two places; 0 when the provider did not say. */
    internal fun megabytes(bytes: Long?): Double = ((bytes ?: 0L) / (1024.0 * 1024.0) * 100).roundToLong() / 100.0

    /** The catalogue's `drop_upload_failed.reason`: `network`, `timeout` or `server`. */
    internal fun uploadFailureReason(error: Exception): String {
        val cause: Exception = if (error is ApiError.Network) error.ioException else error
        return when {
            cause is SocketTimeoutException -> "timeout"
            cause is IOException -> "network"
            else -> "server"
        }
    }

    /** The catalogue's `drop_options_action`. A Follow row is three actions depending on what it said when tapped. */
    internal fun optionAction(option: DropOption, follow: DropFollowState?): String = when (option) {
        DropOption.VIEW_PROFILE -> "view_profile"
        DropOption.FOLLOW -> when (follow) {
            DropFollowState.FOLLOWING -> "unfollow"
            DropFollowState.REQUESTED -> "cancel_request"
            else -> "follow"
        }
        DropOption.REPORT -> "report"
        DropOption.DELETE_DROP -> "delete_drop"
        DropOption.DELETE_EVENT -> "delete_event"
    }
}
