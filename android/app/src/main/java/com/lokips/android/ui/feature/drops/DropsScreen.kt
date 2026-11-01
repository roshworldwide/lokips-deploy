package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.delay

/**
 * The Drops screen. Show it from the existing Drops tab. It has no bottom bar of its own.
 * Built from the Lokips Drops prototype (`drops-page.tsx`); paper, ink and muted
 * follow the app theme so it sits right in dark mode too.
 *
 * @param onOpenProfile receives an author's handle from the viewer.
 */
@Composable
fun DropsScreen(
    store: DropsStore,
    modifier: Modifier = Modifier,
    onOpenProfile: (String) -> Unit = {},
) {
    val people by store.people.collectAsState()
    val events by store.events.collectAsState()
    val mine by store.mine.collectAsState()
    val mineSeenAt by store.mineSeenAt.collectAsState()
    val viewed by store.viewed.collectAsState()
    val notice by store.notice.collectAsState()
    val upload by store.upload.collectAsState()
    val colors = LokipsTheme.colors

    var showMore by rememberSaveable { mutableStateOf(false) }
    var creating by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    // Non-null while the media page is open: which event it drops into (null id = your drops).
    var composer by remember { mutableStateOf<ComposerTarget?>(null) }
    var viewer by remember { mutableStateOf<List<ViewerRoute>?>(null) }

    LaunchedEffect(store) { store.refresh() }
    // drops_tab_opened / drops_closed (the admin's "Left Drops" trigger): once per visit to the tab.
    DisposableEffect(Unit) {
        val openedAt = System.currentTimeMillis()
        DropsTracking.tabOpened()
        onDispose { DropsTracking.tabClosed(openedAt) }
    }
    LaunchedEffect(notice) {
        if (notice != null) {
            delay(2_800)
            store.clearNotice()
        }
    }

    // Unseen people before seen people; sortedBy is stable, so the server's "most recent first" holds within each.
    val ordered = remember(people) { people.sortedBy { !it.unseen } }
    val shownPeople = if (showMore) ordered else ordered.take(DropRules.PEOPLE_PAGE)
    val myEvents = remember(events, store.meId) { events.filter { it.ownerId == store.meId } }
    val otherEvents = remember(events, store.meId) { events.filter { it.ownerId != store.meId } }
    val latest = mine.lastOrNull()
    val mineFresh = mine.any { it.postedAtEpochMs > mineSeenAt }

    Box(
        modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 24.dp),
        ) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(56.dp)
                    .padding(horizontal = 16.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text("Drops", color = DropsPalette.Blue, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em)
            }

            // One row that scrolls sideways. It never wraps onto a second line.
            LazyRow(
                modifier = Modifier.padding(top = 4.dp),
                // 4 dp above and below so no ring (or a seen ring's shadow) touches the row's clip edge.
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "me") {
                    if (latest != null) {
                        Tile("Your drop", "Open your drop", Modifier.width(CircleSize), onClick = { viewer = listOf(ViewerRoute.Mine) }) {
                            DropRing(fresh = mineFresh, gap = colors.background) { RingPicture(latest.thumbUri) }
                        }
                    } else {
                        Tile("Your drop", "Your drop. Add a photo or video.", Modifier.width(CircleSize), onClick = { composer = ComposerTarget(null) }) {
                            PlusMark(colors.background)
                        }
                    }
                }
                items(myEvents, key = { "event:" + it.id }) { event ->
                    Tile(event.name, "Open ${event.name}", Modifier.width(CircleSize), onClick = { viewer = listOf(ViewerRoute.Event(event.id)) }) {
                        DropRing(fresh = store.eventFresh(event, viewed), gap = colors.background) { RingPicture(event.coverUri) }
                    }
                }
                if (latest != null) {
                    item(key = "add") {
                        Tile("+ Drop", "Add a drop", Modifier.width(CircleSize), lines = 1, onClick = { composer = ComposerTarget(null) }) {
                            PlusMark(colors.background)
                        }
                    }
                }
                item(key = "new") {
                    Tile("New event", "Create event", Modifier.width(CircleSize), lines = 1, onClick = { creating = true }) {
                        NewEventMark(ink = colors.ink, paper = colors.background)
                    }
                }
                item(key = "in") {
                    Tile("Drop in event", "Drop in event", Modifier.width(CircleSize), lines = 1, onClick = { picking = true }) {
                        DropInEventMark(ink = colors.ink, paper = colors.background)
                    }
                }
            }

            Text(
                "drop your moments",
                color = colors.muted,
                fontSize = 14.sp,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp),
            )
            notice?.let {
                Text(
                    it,
                    color = DropsPalette.Blue,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp),
                )
            }

            if (shownPeople.isNotEmpty()) {
                TileGrid(shownPeople, Modifier.padding(top = 32.dp)) { person ->
                    Tile(person.name, "Open ${person.name}'s drop", isVerified = person.isVerified, onClick = {
                        val start = ordered.indexOfFirst { it.id == person.id }.coerceAtLeast(0)
                        viewer = ordered.drop(start).map { ViewerRoute.Person(it.id) }
                    }) {
                        DropRing(fresh = person.unseen, gap = colors.background) {
                            DropAvatar(person.avatarUri, person.name, Modifier.fillMaxSize())
                        }
                    }
                }
            }
            if (ordered.size > DropRules.PEOPLE_PAGE) {
                Row(
                    Modifier
                        .padding(top = 16.dp)
                        .align(Alignment.CenterHorizontally)
                        .height(36.dp)
                        .clip(CircleShape)
                        .background(colors.hover)
                        .clickable(role = Role.Button) {
                            if (!showMore) DropsTracking.peopleExpanded(ordered.size - DropRules.PEOPLE_PAGE)
                            showMore = !showMore
                        }
                        .padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(if (showMore) "Less" else "More", color = colors.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Icon(
                        Icons.Filled.KeyboardArrowDown,
                        contentDescription = null,
                        tint = colors.ink,
                        modifier = Modifier
                            .size(14.dp)
                            .graphicsLayer { rotationZ = if (showMore) 180f else 0f },
                    )
                }
            }

            // The user's own events sit in the top row only, never here too.
            if (otherEvents.isNotEmpty()) {
                Text(
                    "EVENT DROPS",
                    color = colors.muted,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 0.16.em,
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 32.dp),
                )
                TileGrid(otherEvents, Modifier.padding(top = 12.dp)) { event ->
                    Tile(event.name, "Open ${event.name}", caption = event.dropCountLabel, onClick = {
                        viewer = listOf(ViewerRoute.Event(event.id))
                    }) {
                        DropRing(fresh = store.eventFresh(event, viewed), gap = colors.background) { RingPicture(event.coverUri) }
                    }
                }
            }
        }

        upload?.let { UploadBanner(it, Modifier.align(Alignment.TopCenter)) }
    }

    if (creating) {
        CreateEventScreen(store = store, onClose = { creating = false })
    }
    if (picking) {
        PickEventScreen(
            store = store,
            onOpen = { id ->
                picking = false
                viewer = listOf(ViewerRoute.Event(id))
            },
            onClose = { picking = false },
        )
    }
    composer?.let { target ->
        DropComposer(store = store, eventId = target.eventId, onClose = { composer = null })
    }
    viewer?.let { queue ->
        key(queue) {
            DropViewer(
                store = store,
                queue = queue,
                onClose = { viewer = null },
                onOpenProfile = { handle ->
                    viewer = null
                    onOpenProfile(handle)
                },
                onDropIn = { eventId ->
                    // The prototype closes the viewer and opens the media page for that event.
                    viewer = null
                    composer = ComposerTarget(eventId)
                },
            )
        }
    }
}

private data class ComposerTarget(val eventId: String?)

/** Four per row inside the screen's vertical scroll (so no lazy grid): `.drop-tray`. Each item sits centred in its column. */
@Composable
private fun <T> TileGrid(items: List<T>, modifier: Modifier = Modifier, content: @Composable (T) -> Unit) {
    Column(
        modifier.padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(18.4.dp),
    ) {
        items.chunked(4).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.4.dp)) {
                row.forEach { item -> Box(Modifier.weight(1f), contentAlignment = Alignment.TopCenter) { content(item) } }
                repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/**
 * A [CircleSize] circle and its 11 sp label ([lines] at most: 2 under photos, 1
 * under the add circles), with an optional caption. In a column narrower than
 * 76 dp it shrinks and stays a circle. Circle and label are one touch target;
 * the press ripple is round and stays on the circle (handoff item 13, A2, A4).
 */
@Composable
private fun Tile(
    label: String,
    clickLabel: String,
    modifier: Modifier = Modifier,
    caption: String? = null,
    lines: Int = 2,
    isVerified: Boolean = false,
    onClick: () -> Unit,
    mark: @Composable () -> Unit,
) {
    val colors = LokipsTheme.colors
    val press = remember { MutableInteractionSource() }
    Column(
        modifier
            .widthIn(max = CircleSize)
            .fillMaxWidth()
            .clickable(interactionSource = press, indication = null, onClickLabel = clickLabel, role = Role.Button, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(1f),
        ) {
            mark()
            // A sibling, not a clip on the mark: a seen ring's shadow falls just outside the circle.
            Box(
                Modifier
                    .matchParentSize()
                    .clip(CircleShape)
                    .indication(press, ripple()),
            )
        }
        val style = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.Medium, lineHeight = 13.sp)
        if (isVerified) {
            // Under the circles the seal shows and the plan badge doesn't: the label is only as wide as the ring.
            NameWithBadges(label, isVerified = true, tier = SubscriptionTier.FREE, style = style, color = colors.ink, showPlan = false)
        } else {
            Text(
                label,
                color = colors.ink,
                style = style,
                maxLines = lines,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (caption != null) {
            Text(caption, color = colors.muted, fontSize = 10.sp, modifier = Modifier.offset(y = (-4).dp))
        }
    }
}

@Composable
private fun RingPicture(image: Uri?) {
    if (image != null) {
        AsyncImage(model = image, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
    }
}

/** `.drop-add`: a blue [RingWidth] circle with a 26 dp plus. */
@Composable
private fun PlusMark(paper: Color) {
    Box(
        Modifier
            .fillMaxSize()
            .background(paper, CircleShape)
            .border(RingWidth, DropsPalette.Blue, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Filled.Add, contentDescription = null, tint = DropsPalette.Blue, modifier = Modifier.size(26.dp))
    }
}

/**
 * `.event-mark`: "New event!" handwritten on two lines, tilted, with the plus in
 * the lower middle. The ring stays ink, as on iOS (handoff item 13 asks for blue;
 * the iOS build wins where they disagree).
 */
@Composable
private fun NewEventMark(ink: Color, paper: Color) {
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .background(paper, CircleShape)
            .border(RingWidth, ink, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            "New\nevent!",
            color = ink,
            style = TextStyle(
                fontFamily = HandFamily,
                fontSize = 16.8.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.03).em,
                lineHeight = 0.78.em,
                textAlign = TextAlign.Center,
            ),
            modifier = Modifier
                .width(56.dp)
                .graphicsLayer {
                    rotationZ = -7f
                    translationY = -6.7.dp.toPx()
                },
        )
        Icon(
            Icons.Filled.Add,
            contentDescription = null,
            tint = ink,
            modifier = Modifier
                .align(Alignment.TopCenter)
                .offset(y = maxHeight * 0.76f - 10.dp)
                .size(20.dp),
        )
    }
}

/** `.event-party`: a filled circle with a party popper and a small blue plus. */
@Composable
private fun DropInEventMark(ink: Color, paper: Color) {
    Box(
        Modifier
            .fillMaxSize()
            .background(ink, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(DropsIcons.PartyPopper, contentDescription = null, tint = paper, modifier = Modifier.size(20.dp))
        Box(
            Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 5.6.dp, bottom = 5.6.dp)
                .size(14.dp)
                .background(DropsPalette.Blue, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, contentDescription = null, tint = DropsPalette.Paper, modifier = Modifier.size(12.dp))
        }
    }
}
