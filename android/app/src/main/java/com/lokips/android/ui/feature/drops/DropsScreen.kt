package com.lokips.android.ui.feature.drops

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/**
 * The Drops screen. Show it from the existing Drops tab. It has no bottom bar of its own.
 *
 * @param onOpenProfile receives the author's handle when someone taps "by @handle" in the viewer.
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
    val mineUnseen by store.mineUnseen.collectAsState()
    val notice by store.notice.collectAsState()
    val uploading by store.uploadingLabel.collectAsState()
    val context = LocalContext.current

    var showMore by rememberSaveable { mutableStateOf(false) }
    var creating by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    var composing by remember { mutableStateOf(false) }
    var viewer by remember { mutableStateOf<ViewerRoute?>(null) }

    LaunchedEffect(store) { store.refresh() }
    LaunchedEffect(notice) {
        if (notice != null) {
            delay(2_500)
            store.clearNotice()
        }
    }

    val ordered = remember(people) { people.sortedByDescending { it.unseen } }
    val shownPeople = if (showMore) ordered else ordered.take(DropRules.PEOPLE_PAGE)
    val myEvents = remember(events, store.meId) { events.filter { it.ownerId == store.meId } }

    Box(modifier.fillMaxSize()) {
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 24.dp),
        ) {
            Text(
                "Drops",
                color = DropsPalette.Blue,
                fontSize = 20.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            )

            // One row that scrolls sideways. It never wraps onto a second line.
            LazyRow(
                contentPadding = PaddingValues(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (mine.isNotEmpty()) {
                    item(key = "me") {
                        RingItem("Your drop", mine.last().mediaUri, mineUnseen) { viewer = ViewerRoute.Mine }
                    }
                }
                items(myEvents, key = { "event:" + it.id }) { event ->
                    RingItem(event.name, event.coverUri, event.unseen) { viewer = ViewerRoute.Event(event.id) }
                }
                item(key = "add") { AddItem("+ Drop", Icons.Filled.Add) { composing = true } }
                item(key = "new") { AddItem("New event", Icons.Filled.Add) { creating = true } }
                item(key = "in") { AddItem("Drop in", Icons.Filled.DateRange) { picking = true } }
            }

            Text(
                "drop your moments",
                fontSize = 14.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 18.dp, bottom = 22.dp),
            )

            RingGrid(shownPeople) { person ->
                RingItem(person.name, person.avatarUri, person.unseen) { viewer = ViewerRoute.Person(person.id) }
            }
            if (ordered.size > DropRules.PEOPLE_PAGE) {
                TextButton(onClick = { showMore = !showMore }, modifier = Modifier.padding(horizontal = 6.dp)) {
                    Text(if (showMore) "Less" else "More", fontWeight = FontWeight.SemiBold)
                }
            }

            if (events.isNotEmpty()) {
                Text(
                    "Event drops",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 22.dp, bottom = 12.dp),
                )
                RingGrid(events) { event ->
                    RingItem(event.name, event.coverUri, event.unseen, caption = event.dropCountLabel) {
                        viewer = ViewerRoute.Event(event.id)
                    }
                }
            }
        }

        uploading?.let { label -> UploadBanner(label, Modifier.align(Alignment.TopCenter)) }

        notice?.let { text ->
            Text(
                text,
                color = Color.White,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 16.dp)
                    .background(DropsPalette.Ink, CircleShape)
                    .padding(horizontal = 18.dp, vertical = 12.dp),
            )
        }
    }

    if (creating) {
        CreateEventSheet(store = store, onClose = { creating = false })
    }
    if (picking) {
        PickEventSheet(
            store = store,
            onOpen = { id ->
                picking = false
                viewer = ViewerRoute.Event(id)
            },
            onClose = { picking = false },
        )
    }
    if (composing) {
        ComposerSheet(
            eventId = null,
            onPost = { uri, kind -> store.post(context, uri, kind, null) },
            onClose = { composing = false },
        )
    }
    viewer?.let { route ->
        key(route) {
            DropViewer(
                store = store,
                route = route,
                onClose = { viewer = null },
                onOpenProfile = { id ->
                    viewer = null
                    onOpenProfile(id)
                },
            )
        }
    }
}

/** "Uploading your drop" pill. MainScaffold shows it over the other screens too. */
@Composable
fun UploadBanner(label: String, modifier: Modifier = Modifier) {
    Row(
        modifier
            .padding(top = 8.dp)
            .background(DropsPalette.Ink, CircleShape)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
        Text(label, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** Four per row, inside the screen's vertical scroll (so no lazy grid). */
@Composable
private fun <T> RingGrid(items: List<T>, content: @Composable (T) -> Unit) {
    Column(
        Modifier.padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        items.chunked(4).forEach { row ->
            Row(Modifier.fillMaxWidth()) {
                row.forEach { item ->
                    Box(Modifier.weight(1f), contentAlignment = Alignment.TopCenter) { content(item) }
                }
                repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun RingItem(
    title: String,
    image: Uri?,
    unseen: Boolean,
    caption: String? = null,
    onClick: () -> Unit,
) {
    Column(
        Modifier
            .width(76.dp)
            .clickable(onClickLabel = title, role = Role.Button, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        RingImage(image = image, unseen = unseen, size = 76.dp)
        Text(title, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
        if (caption != null) {
            Text(caption, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun AddItem(title: String, icon: ImageVector, onClick: () -> Unit) {
    Column(
        Modifier
            .width(76.dp)
            .clickable(onClickLabel = title, role = Role.Button, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier
                .size(76.dp)
                .border(2.dp, DropsPalette.Blue, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = DropsPalette.Blue)
        }
        Text(title, fontSize = 11.sp, textAlign = TextAlign.Center, maxLines = 1)
    }
}
