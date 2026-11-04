package com.lokips.android.ui.feature.drops

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

/**
 * Opening the Drops viewer from outside the Drops tab — a profile's drop ring
 * (item 3, A3) or a `drop_mention` card in a chat (A2.3).
 *
 * Both need the same three things, which is why they share one host: load the
 * ring or the drop into the store first, open the viewer on exactly it, and
 * close back to wherever the viewer came from rather than landing on the Drops
 * page.
 *
 * Hosted from `MainScaffold`, next to the upload banner, because the store lives
 * there — Activity-scoped and keyed per account, outside the NavHost — and
 * because the viewer is a full-screen dialog that must sit above whatever screen
 * asked for it.
 */

/** What someone asked the viewer to open. */
internal sealed interface DropsOpenRequest {
    /** A profile's ring: that person's live drops, then close. */
    data class Person(val userId: String) : DropsOpenRequest

    /** A chat card or notification: one drop, inside its own ring or event. */
    data class Drop(val dropId: String) : DropsOpenRequest
}

/**
 * Resolves [request] and shows the viewer, or closes straight away when there
 * is nothing to show.
 *
 * "Nothing to show" is the common, expected case, not an error: drops expire
 * after 24 hours, so a ring the profile drew a moment ago or a card from
 * yesterday can both resolve to nothing. A3 says to set the ring to none and do
 * nothing else — so this renders no error and no empty viewer, it just closes.
 */
@Composable
internal fun DropsOpenHost(
    store: DropsStore,
    request: DropsOpenRequest,
    onClose: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onDropIn: (String) -> Unit,
) {
    // null = still resolving; an empty queue = nothing to show.
    var opened by remember(request) { mutableStateOf<Pair<List<ViewerRoute>, String?>?>(null) }

    LaunchedEffect(request) {
        opened = when (request) {
            is DropsOpenRequest.Person -> {
                val person = store.ensurePerson(request.userId)
                when {
                    person == null || person.segments.isEmpty() -> emptyList<ViewerRoute>() to null
                    // Your own drops are the "Mine" ring, not a person row.
                    person.id == store.meId -> listOf(ViewerRoute.Mine) to null
                    else -> listOf(ViewerRoute.Person(person.id)) to null
                }
            }

            is DropsOpenRequest.Drop -> {
                val found = store.ensureDrop(request.dropId)
                val segment = found?.segment
                when {
                    found == null || !found.available || segment == null -> emptyList<ViewerRoute>() to null
                    // An event drop opens inside its event, as A2.3 requires.
                    found.event != null -> listOf(ViewerRoute.Event(found.event.id)) to segment.id
                    segment.isMine -> listOf(ViewerRoute.Mine) to segment.id
                    found.person != null -> listOf(ViewerRoute.Person(found.person.id)) to segment.id
                    else -> emptyList<ViewerRoute>() to null
                }
            }
        }
    }

    val resolved = opened ?: return
    val (queue, startDropId) = resolved
    if (queue.isEmpty()) {
        // Close once, not on every recomposition while the parent catches up.
        LaunchedEffect(request) { onClose() }
        return
    }
    // Keyed on the queue like DropsScreen does, so a second request rebuilds the
    // viewer rather than reusing the first one's internal position.
    DropViewer(
        store = store,
        queue = queue,
        onClose = onClose,
        onOpenProfile = onOpenProfile,
        onDropIn = onDropIn,
        startDropId = startDropId,
        // drop_ring_opened.source: a profile's ring ("View drop"), or the drop_mention card in a chat.
        source = if (request is DropsOpenRequest.Person) "profile" else "message_card",
    )
}
