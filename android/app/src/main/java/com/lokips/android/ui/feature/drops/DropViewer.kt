package com.lokips.android.ui.feature.drops

import com.lokips.android.core.common.FeatureFlags
import com.lokips.android.store.DeviceSettings
// The app's five reactions live with the message ones (`internal`, same module)
// rather than being restated here: one set, one place it can change.
import com.lokips.android.ui.feature.messages.QUICK_REACTIONS
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseOutExpo
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.media3.common.Player
import coil3.compose.AsyncImage
import kotlin.math.abs
import kotlin.math.max
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Full-screen viewer (`viewer.tsx`) over a queue of rings: your drops, the
 * people from the one you tapped onward, or one event. Tap the right side for
 * the next drop, the left for the previous; swipe sideways between people;
 * swipe down to close. [onDropIn] opens the composer for an event.
 */
@Composable
fun DropViewer(
    store: DropsStore,
    queue: List<ViewerRoute>,
    onClose: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onDropIn: (String) -> Unit,
    /**
     * Item 3, A2.3: open on this drop rather than where the ring left off —
     * a `drop_mention` card or notification names one. Ignored when the drop is
     * not in the queue's first ring.
     *
     * "Play only this person, then close" needs no parameter: a one-element
     * [queue] already has no next ring, so the last segment dismisses.
     */
    startDropId: String? = null,
    /** Where it was opened from, for `drop_ring_opened`: `tray` (the Drops page), `profile` (a profile's ring) or `message_card`. */
    source: String = "tray",
) {
    DropsDialog(onDismiss = onClose) {
        ViewerContent(store, queue, onClose, onOpenProfile, onDropIn, startDropId, source)
    }
}

/** What one shown drop adds up to, for `drop_viewed`: the clock fills it in, the effect that ends it reports it. */
private class ShownRun {
    var watchMs = 0L
    var completed = false
}

private enum class Hop { NEXT, PREV }

private enum class Bars { LIVE, FULL, EMPTY }

private sealed interface PendingDelete {
    data class Drop(val segment: DropSegment) : PendingDelete
    data class Event(val id: String) : PendingDelete
}

/** What the gesture loop needs about "now", refreshed every composition. `own`: the drop on screen is yours. */
private data class Nav(val seg: Int, val count: Int, val mine: Boolean, val hasNext: Boolean, val canBack: Boolean, val own: Boolean)

private val Slide = CubicBezierEasing(0.22f, 0.8f, 0.24f, 1f)

/** Item 9, A1: the black band under the card — 8 dp, the 56 dp reply bar, 8 dp (plus the nav bar). */
private val BandHeight = 72.dp

/** Item 9, A2: black 30 %, radius 2, 1 dp down, under the header's text so it reads on a white photo. */
private val HeaderShadow = TextStyle(
    shadow = androidx.compose.ui.graphics.Shadow(Color.Black.copy(alpha = 0.3f), androidx.compose.ui.geometry.Offset(0f, 1f), 2f),
)

@Composable
private fun ViewerContent(
    store: DropsStore,
    queue: List<ViewerRoute>,
    onClose: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onDropIn: (String) -> Unit,
    startDropId: String? = null,
    source: String = "tray",
) {
    val people by store.people.collectAsState()
    val events by store.events.collectAsState()
    val mine by store.mine.collectAsState()
    val notice by store.notice.collectAsState()

    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .background(Color.Black),
    ) {
        val widthPx = constraints.maxWidth.toFloat()
        val heightPx = constraints.maxHeight.toFloat()
        val density = LocalDensity.current
        val scope = rememberCoroutineScope()
        val focusManager = LocalFocusManager.current
        val close by rememberUpdatedState(onClose)

        var rings by remember { mutableStateOf(queue) }
        var index by remember { mutableIntStateOf(0) }
        var seg by remember { mutableIntStateOf(0) }
        val savedSeg = remember { HashMap<String, Int>() }
        // Tracking only: why the drop on screen is about to go (`drop_viewed.exit`), and where the next ring was opened from.
        val exitReason = remember { arrayOf("other") }
        val ringSource = remember { arrayOf(source) }
        var hop by remember { mutableStateOf<Hop?>(null) }
        var progress by remember { mutableFloatStateOf(0f) }
        var holding by remember { mutableStateOf(false) }
        var animating by remember { mutableStateOf(false) }
        var replying by remember { mutableStateOf(false) }
        var draft by remember { mutableStateOf("") }
        var muted by remember { mutableStateOf(false) }
        var menuOpen by remember { mutableStateOf(false) }
        var pendingDelete by remember { mutableStateOf<PendingDelete?>(null) }
        // Item 9: the report flow, open for this segment.
        var reporting by remember { mutableStateOf<DropSegment?>(null) }
        var flash by remember { mutableStateOf<String?>(null) }
        var flashRun by remember { mutableIntStateOf(0) }
        var video by remember { mutableStateOf<Pair<String, Player>?>(null) }
        var videoEnded by remember { mutableStateOf(false) }
        // Your drop's "Viewed by" sheet, open for this segment.
        var viewersOf by remember { mutableStateOf<DropSegment?>(null) }
        // Item 3, A2.5: the profile chip over a tapped mention or reshare card.
        var chip by remember { mutableStateOf<DropChipTarget?>(null) }
        // Drag offsets follow the finger; the Animatables run the programmatic motion.
        var dragX by remember { mutableFloatStateOf(0f) }
        var dragY by remember { mutableFloatStateOf(0f) }
        val slide = remember { Animatable(0f) }
        val lift = remember { Animatable(0f) }
        val appear = remember { Animatable(0f) }

        fun segmentsOf(route: ViewerRoute): List<DropSegment> = when (route) {
            ViewerRoute.Mine -> mine
            is ViewerRoute.Person -> people.firstOrNull { it.id == route.id }?.segments.orEmpty()
            is ViewerRoute.Event -> events.firstOrNull { it.id == route.id }?.segments.orEmpty()
        }

        val route = rings.getOrNull(index) ?: rings.first()
        val routeEvent = (route as? ViewerRoute.Event)?.let { r -> events.firstOrNull { it.id == r.id } }
        val segments = segmentsOf(route)
        val segIndex = seg.coerceIn(0, max(0, segments.lastIndex))
        val segment = segments.getOrNull(segIndex)
        val isMineRing = route == ViewerRoute.Mine
        val ownedEvent = routeEvent?.takeIf { it.ownerId == store.meId }
        // Only the Report drop row waits on the flag (item 9, D2); the rest ships to everyone.
        val context = LocalContext.current
        // Settings > Accessibility > Reduce motion: the viewer's slides and fades become cuts.
        val reduce = DeviceSettings.reduceMotion(context)
        val reportOn = remember { FeatureFlags.isOn(context, FeatureFlags.Flag.DROPS_REPORT_V1) }

        // Item 3, A2.3: start on the drop a card or notification named. Once
        // only — after that the ring steps normally.
        LaunchedEffect(Unit) {
            if (startDropId == null) return@LaunchedEffect
            val at = segmentsOf(rings.first()).indexOfFirst { it.id == startDropId }
            if (at >= 0) seg = at
        }

        // Stepping to another drop or person drops the chip: it names someone on
        // the drop that was showing when it opened.
        LaunchedEffect(route.ringId, segment?.id) { chip = null }

        // Tracking: the ... sheet opening, and the profile chip appearing over a mention or a reshared card.
        LaunchedEffect(menuOpen) {
            if (menuOpen) segment?.let { DropsTracking.optionsOpened(it, it.eventId != null) }
        }
        LaunchedEffect(chip) {
            val shown = chip ?: return@LaunchedEffect
            segment?.let { DropsTracking.tagChipShown(it.id, shown.reshare) }
        }

        val imeBottom = WindowInsets.ime.getBottom(density)
        val navBottom = WindowInsets.navigationBars.getBottom(density)
        val keyboardUp = imeBottom > navBottom
        val paused = holding || animating || replying || keyboardUp || menuOpen ||
            pendingDelete != null || viewersOf != null || reporting != null || chip != null
        val isPaused by rememberUpdatedState(paused)
        val nav by rememberUpdatedState(
            Nav(segIndex, segments.size, isMineRing, hasNext = index < rings.lastIndex, canBack = index > 0, own = segment?.isMine == true),
        )

        fun dismiss() {
            if (animating) return
            animating = true
            if (exitReason[0] != "report") exitReason[0] = "close"
            focusManager.clearFocus()
            scope.launch {
                lift.snapTo(lift.value + dragY)
                dragY = 0f
                lift.animateTo(heightPx, if (reduce) snap() else tween(340, easing = EaseOutExpo))
                close()
            }
        }

        fun springBack() {
            scope.launch {
                slide.snapTo(slide.value + dragX)
                dragX = 0f
                slide.animateTo(0f, if (reduce) snap() else tween(240, easing = Slide))
            }
            scope.launch {
                lift.snapTo(lift.value + dragY)
                dragY = 0f
                lift.animateTo(0f, if (reduce) snap() else tween(240, easing = Slide))
            }
        }

        /** Moves to the next or previous person, sliding the panes. */
        fun slideTo(next: Boolean) {
            if (animating) return
            animating = true
            scope.launch {
                slide.snapTo(slide.value + dragX)
                dragX = 0f
                slide.animateTo(if (next) -widthPx else widthPx, if (reduce) snap() else tween(240, easing = Slide))
                savedSeg[rings[index].ringId] = seg
                if (next) {
                    index += 1
                    seg = 0
                } else {
                    index -= 1
                    seg = savedSeg[rings[index].ringId] ?: max(0, segmentsOf(rings[index]).lastIndex)
                }
                hop = null
                progress = 0f
                slide.snapTo(0f)
                animating = false
            }
        }

        fun nextStep() {
            val n = nav
            when {
                n.seg < n.count - 1 -> {
                    dragX = 0f
                    hop = Hop.NEXT
                    seg = n.seg + 1
                }
                n.mine || !n.hasNext -> dismiss()
                else -> slideTo(next = true)
            }
        }

        fun prevStep() {
            val n = nav
            when {
                n.seg > 0 -> {
                    dragX = 0f
                    hop = Hop.PREV
                    seg = n.seg - 1
                }
                n.mine || !n.canBack -> springBack()
                else -> slideTo(next = false)
            }
        }

        /**
         * Item 9, A5: the reported drop's segments leave the viewer and the tray; the
         * viewer goes on as if it had finished — the next segment, the next person, or closed.
         */
        fun afterReport(hidden: List<String>) {
            exitReason[0] = "report"
            val gone = hidden.toSet()
            store.hide(gone)
            hop = null
            progress = 0f
            val ahead = segments.drop(segIndex).count { it.id !in gone }
            val left = segments.count { it.id !in gone }
            when {
                ahead > 0 -> seg = segments.take(segIndex).count { it.id !in gone }
                route is ViewerRoute.Event || index >= rings.lastIndex -> dismiss()
                // Nobody left in this ring: the next person takes its place.
                left == 0 -> {
                    rings = rings.filterIndexed { i, _ -> i != index }
                    seg = 0
                }
                else -> slideTo(next = true)
            }
        }

        val goNext by rememberUpdatedState(::nextStep)
        val goPrev by rememberUpdatedState(::prevStep)
        val goDismiss by rememberUpdatedState(::dismiss)
        val goSpring by rememberUpdatedState(::springBack)
        val showViewers by rememberUpdatedState<() -> Unit>({ viewersOf = segment })

        // Opens in place over the whole screen, a page of its own like Instagram's stories —
        // not a sheet sliding up over Drops, which read as a pop-up.
        LaunchedEffect(Unit) { appear.animateTo(1f, if (reduce) snap() else tween(180)) }
        BackHandler(enabled = !animating) { dismiss() }

        // Back or the hide key closes the keyboard but keeps focus; drop it too so the drop resumes.
        LaunchedEffect(keyboardUp) { if (!keyboardUp && replying) focusManager.clearFocus() }

        // One drop_ring_opened per ring shown (and drop_event_opened for an event). The first says where the
        // viewer was opened from; a ring reached by swiping says so. Read before markSeen, which clears "unseen".
        LaunchedEffect(route.ringId) {
            val wasUnseen = when (route) {
                ViewerRoute.Mine -> mine.any { it.postedAtEpochMs > store.mineSeenAt.value }
                is ViewerRoute.Person -> people.firstOrNull { it.id == route.id }?.unseen == true
                is ViewerRoute.Event -> routeEvent?.let { store.eventFresh(it, store.viewed.value) } == true
            }
            DropsTracking.ringOpened(route, store.meId, wasUnseen, segments.size, ringSource[0])
            routeEvent?.let { DropsTracking.eventOpened(it, it.ownerId == store.meId, ringSource[0]) }
            ringSource[0] = "swipe"
            store.markSeen(route.ringId)
        }

        // A deleted event, or a ring with nothing left, closes. An event with no drops shows its empty state.
        LaunchedEffect(route, segments.isEmpty(), routeEvent == null) {
            if ((route is ViewerRoute.Event && routeEvent == null) || (route !is ViewerRoute.Event && segments.isEmpty())) close()
        }

        // drop_viewed: the clock below fills `shownRun`; leaving the drop (a step, a swipe, a close) reports it.
        val shownRun = remember(route.ringId, segment?.id) { ShownRun() }
        DisposableEffect(route.ringId, segment?.id) {
            val shown = segment
            val shownRoute = route
            val position = segIndex
            onDispose {
                if (shown != null && shownRun.watchMs > 0) {
                    DropsTracking.viewed(shown, shownRoute, position, shownRun.watchMs, shownRun.completed, if (shownRun.completed) "completed" else exitReason[0])
                }
                exitReason[0] = "other"
            }
        }

        // The clock: a new drop starts fresh (reply cleared, keyboard closed, timer at zero),
        // pauses with the finger down, the keyboard up or a menu open, and moves on at the end.
        LaunchedEffect(route.ringId, segment?.id) {
            draft = ""
            replying = false
            focusManager.clearFocus()
            progress = 0f
            videoEnded = false
            menuOpen = false
            val current = segment ?: return@LaunchedEffect
            val isVideo = current.kind == DropMediaKind.VIDEO
            val lengthMs = current.lengthMs
            val startMs = (current.startSec * 1000).toLong()
            var clockMs = 0L
            var lastFrame = -1L
            while (isActive) {
                val now = withFrameMillis { it }
                if (isPaused) {
                    lastFrame = -1L
                    continue
                }
                if (isVideo) {
                    val view = video?.takeIf { it.first == current.id }?.second ?: continue
                    clockMs = view.currentPosition - startMs
                } else {
                    if (lastFrame >= 0) clockMs += now - lastFrame
                    lastFrame = now
                }
                progress = (clockMs.toFloat() / lengthMs).coerceIn(0f, 1f)
                shownRun.watchMs = clockMs
                if (clockMs >= lengthMs || videoEnded) {
                    shownRun.completed = true
                    goNext()
                    break
                }
            }
        }

        val tapSlop = with(density) { 16.dp.toPx() }
        val lockSlop = with(density) { 8.dp.toPx() }
        val flickPx = with(density) { 24.dp.toPx() }
        val closePx = with(density) { 110.dp.toPx() }
        val bandTop by rememberUpdatedState(heightPx - with(density) { BandHeight.toPx() } - navBottom)

        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    alpha = appear.value
                    translationY = lift.value + dragY - (imeBottom - navBottom).coerceAtLeast(0)
                }
                .background(Color.Black)
                .pointerInput(widthPx) {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        menuOpen = false
                        // The empty-event screen has its own buttons and no drops to step through;
                        // the viewers sheet takes its own touches.
                        if (animating || nav.count == 0 || viewersOf != null) return@awaitEachGesture
                        // With the keyboard up, a tap only closes it.
                        if (replying) {
                            focusManager.clearFocus()
                            return@awaitEachGesture
                        }
                        holding = true
                        val start = down.position
                        var last = start
                        var lastTime = down.uptimeMillis
                        var lock: Char? = null
                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            last = change.position
                            lastTime = change.uptimeMillis
                            if (!change.pressed) break
                            val dx = last.x - start.x
                            val dy = last.y - start.y
                            if (lock == null && (abs(dx) > lockSlop || abs(dy) > lockSlop)) lock = if (abs(dx) > abs(dy)) 'x' else 'y'
                            if (lock == 'x' && !nav.mine) {
                                var x = dx
                                if (x > 0 && !nav.canBack) x *= 0.25f
                                if (x < 0 && !nav.hasNext) x *= 0.25f
                                dragX = x
                                change.consume()
                            } else if (lock == 'y' && dy > 0) {
                                dragY = dy
                                change.consume()
                            } else if (lock == 'y') {
                                // Up: on your drop it opens who viewed it; anywhere else it does nothing.
                                change.consume()
                            }
                        }
                        holding = false
                        val dx = last.x - start.x
                        val dy = last.y - start.y
                        val dt = lastTime - down.uptimeMillis
                        when {
                            // Taps step only inside the card; the black band is just its controls (A1).
                            lock == null -> if (abs(dx) < tapSlop && abs(dy) < tapSlop && dt < 340 && start.y < bandTop) {
                                // Item 3, A2.5 point 3: while the chip shows, a
                                // tap anywhere else only hides it and resumes.
                                // The chip and the pills take their own taps, so
                                // a tap reaching here is always "somewhere else".
                                if (chip != null) {
                                    chip = null
                                } else {
                                    when {
                                        start.x > widthPx * 0.7f -> {
                                            exitReason[0] = "tap_next"
                                            goNext()
                                        }
                                        start.x < widthPx * 0.3f -> {
                                            exitReason[0] = "tap_back"
                                            goPrev()
                                        }
                                    }
                                }
                            }
                            lock == 'y' -> when {
                                dy > closePx -> goDismiss()
                                dy < -flickPx && nav.own -> {
                                    goSpring()
                                    showViewers()
                                }
                                else -> goSpring()
                            }
                            else -> {
                                val n = nav
                                val canNext = n.seg < n.count - 1 || (!n.mine && n.hasNext)
                                val canPrev = n.seg > 0 || (!n.mine && n.canBack)
                                when {
                                    (dx < -widthPx * 0.18f || (dx < -flickPx && dt < 280)) && canNext -> {
                                        exitReason[0] = "swipe"
                                        goNext()
                                    }
                                    (dx > widthPx * 0.18f || (dx > flickPx && dt < 280)) && canPrev -> {
                                        exitReason[0] = "swipe"
                                        goPrev()
                                    }
                                    else -> goSpring()
                                }
                            }
                        }
                    }
                },
        ) {
            if (segment == null && routeEvent != null) {
                EmptyEvent(
                    event = routeEvent,
                    owned = ownedEvent != null,
                    onMenu = { menuOpen = true },
                    onDropIn = {
                        DropsTracking.dropInTapped(routeEvent.id, "empty_state")
                        onDropIn(routeEvent.id)
                    },
                    onClose = ::dismiss,
                )
            } else if (segment != null) {
                // Item 9, A1: the drop sits in a card with 12 dp corners, the reply bar on
                // the black band below it — so a white photo can't swallow the controls.
                // Its status-bar padding is consumed, so the panes' own adds nothing.
                Box(
                    Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .padding(bottom = BandHeight + with(density) { navBottom.toDp() })
                        .clip(RoundedCornerShape(12.dp))
                        .background(DropsPalette.Stage),
                ) {
                // The pager: this person, and their neighbours ready to slide in.
                for (i in (index - 1)..(index + 1)) {
                    val paneRoute = rings.getOrNull(i)
                    if (paneRoute != null) key(paneRoute.ringId) {
                        val live = i == index
                        val paneSegments = if (live) segments else segmentsOf(paneRoute)
                        val personHandle = (paneRoute as? ViewerRoute.Person)?.let { p -> people.firstOrNull { it.id == p.id }?.handle }
                        Box(
                            Modifier
                                .fillMaxSize()
                                .graphicsLayer { translationX = (i - index) * widthPx + slide.value + dragX },
                        ) {
                            Pane(
                                route = paneRoute,
                                title = titleOf(paneRoute, people, events),
                                avatar = avatarOf(paneRoute, people, events),
                                segments = paneSegments,
                                seg = if (live) segIndex else (savedSeg[paneRoute.ringId] ?: 0),
                                bars = when {
                                    live -> Bars.LIVE
                                    i < index -> Bars.FULL
                                    else -> Bars.EMPTY
                                },
                                progress = if (live) progress else 0f,
                                hop = if (live) hop else null,
                                widthPx = widthPx,
                                paused = paused,
                                muted = muted,
                                onVideoReady = { id, player -> video = id to player },
                                onVideoEnded = { videoEnded = true },
                                onAuthor = { handle -> onOpenProfile(handle) },
                                onTitle = personHandle?.let { handle -> { onOpenProfile(handle) } },
                                onChipTarget = { chip = it },
                            )
                        }
                    }
                }
                // Typing a reply dims the card, not the band (A1).
                if (replying) Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = 0.4f)))
                // Item 3, A2.5: inside the card, so the chip's stage pixels are
                // the same ones the pills were placed in. Last, so it draws over
                // the media and takes its own tap.
                chip?.let { target ->
                    DropProfileChip(
                        target = target,
                        onOpenProfile = { handle ->
                            chip = null
                            if (target.userId.isNotEmpty()) DropsTracking.profileViewed(target.userId, target.userId == store.meId, "drop_tag")
                            onOpenProfile(handle)
                        },
                        modifier = Modifier.matchParentSize(),
                    )
                }
                }

                // Top right: Drop in (events), sound (videos), options, close.
                Row(
                    Modifier
                        .align(Alignment.TopEnd)
                        .statusBarsPadding()
                        .padding(top = 24.dp, end = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (routeEvent != null) {
                        DropInPill {
                            DropsTracking.dropInTapped(routeEvent.id, "header")
                            onDropIn(routeEvent.id)
                        }
                    }
                    if (segment.kind == DropMediaKind.VIDEO) {
                        RoundIcon(
                            if (muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                            if (muted) "Unmute" else "Mute",
                            size = 44.dp,
                            iconSize = 20.dp,
                            onClick = { muted = !muted },
                        )
                    }
                    // Item 9: on every drop now, opening the options sheet (it pauses the drop).
                    RoundIcon(Icons.Outlined.MoreHoriz, "More options", size = 44.dp, iconSize = 20.dp, onClick = { menuOpen = true })
                    RoundIcon(
                        Icons.Filled.Close,
                        if (replying) "Exit reply" else "Close drop",
                        size = 44.dp,
                        iconSize = 20.dp,
                        onClick = {
                            if (replying) {
                                draft = ""
                                focusManager.clearFocus()
                            } else {
                                dismiss()
                            }
                        },
                    )
                }

                // On your drops, a drop posted into an event carries a pink chip that opens the event.
                if (isMineRing) {
                    segment.eventId?.let { id -> events.firstOrNull { it.id == id } }?.let { event ->
                        EventChip(
                            event,
                            Modifier
                                .align(Alignment.TopEnd)
                                .statusBarsPadding()
                                .padding(top = 96.dp, end = 12.dp),
                        ) {
                            savedSeg.clear()
                            ringSource[0] = "event_chip"
                            rings = listOf(ViewerRoute.Event(event.id))
                            index = 0
                            seg = 0
                            hop = null
                        }
                    }
                }

                val bottomPad = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(bottom = if (keyboardUp) 8.dp else with(density) { navBottom.toDp() + 8.dp })
                if (segment.isMine) {
                    // Your own drop: no heart, no reply — the server's real counts, when it sent them.
                    // Tapping them (or swiping up) shows who viewed and who liked it.
                    segment.likeCount?.let { likes ->
                        OwnMarks(
                            likes = likes,
                            views = segment.viewCount ?: 0,
                            onClick = { viewersOf = segment },
                            modifier = bottomPad.padding(horizontal = 12.dp),
                        )
                    }
                } else {
                    // ONE send path for the typed reply and the one-tap
                    // reaction. The draft reset, the focus drop and the
                    // "Replying" / "Reply sent" flash have to behave the same
                    // whichever one sent it, and a second copy of this is how
                    // they would stop.
                    val send: (String) -> Unit = { body ->
                        val text = body.trim()
                        if (text.isNotEmpty()) {
                            store.sendReply(segment.id, text)
                            draft = ""
                            focusManager.clearFocus()
                            val run = ++flashRun
                            flash = "Replying"
                            scope.launch {
                                delay(160)
                                if (flashRun == run) flash = "Reply sent"
                                delay(1_000)
                                if (flashRun == run) flash = null
                            }
                        }
                    }
                    ReplyBar(
                        segment = segment,
                        replyTo = segment.authorName.ifBlank { titleOf(route, people, events) },
                        draft = draft,
                        onDraft = { draft = it.take(DropRules.REPLY_MAX) },
                        // From the store, so a like is still there when the drop is opened again.
                        liked = segment.isLiked,
                        onLike = { store.setLiked(segment.id, !segment.isLiked) },
                        onFocus = { replying = it },
                        onSend = { send(draft) },
                        onReact = send,
                        // Typing needs the room, and the row is back the moment
                        // the keyboard goes.
                        showReactions = !keyboardUp,
                        modifier = bottomPad,
                    )
                }
            }

            viewersOf?.let { own ->
                ViewersSheet(store, own, onClose = { viewersOf = null }, onOpenProfile = onOpenProfile)
            }

            (flash ?: notice)?.let { text ->
                Text(
                    text,
                    color = DropsPalette.Paper,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    modifier = Modifier
                        .align(Alignment.Center)
                        .background(DropsPalette.Blue, CircleShape)
                        .padding(horizontal = 13.dp, vertical = 6.dp),
                )
            }
        }

        // Item 9: the options sheet and the report flow, over the viewer (outside its gestures).
        if (menuOpen && (segment != null || ownedEvent != null)) {
            val other = segment?.takeIf { !it.isMine }
            DropOptionsSheet(
                author = segment,
                avatar = segment?.let { s -> people.firstOrNull { it.id == s.authorId }?.avatarUri },
                follow = other?.let { store.followState(it.authorId) },
                showReport = other != null && reportOn,
                canDeleteDrop = segment?.isMine == true,
                canDeleteEvent = ownedEvent != null,
                onPick = { option ->
                    menuOpen = false
                    segment?.let { DropsTracking.optionsAction(it.id, option, other?.let { s -> store.followState(s.authorId) }) }
                    when (option) {
                        // Exactly what "by @handle" does.
                        DropOption.VIEW_PROFILE -> segment?.let {
                            DropsTracking.profileViewed(it.authorId, it.authorId == store.meId, "drop_options")
                            onOpenProfile(it.authorHandle)
                        }
                        DropOption.FOLLOW -> other?.let { s ->
                            store.followState(s.authorId)?.let { from -> store.setFollowing(s.authorId, s.authorHandle, from) }
                        }
                        DropOption.REPORT -> {
                            reporting = other
                            other?.let { DropsTracking.reportStarted(it.id, it.eventId != null) }
                        }
                        DropOption.DELETE_DROP -> segment?.let { pendingDelete = PendingDelete.Drop(it) }
                        DropOption.DELETE_EVENT -> ownedEvent?.let { pendingDelete = PendingDelete.Event(it.id) }
                    }
                },
                onDismiss = { menuOpen = false },
            )
        }
        reporting?.let { target ->
            DropReportFlow(
                dropId = target.id,
                send = { clientReportId, reason, details -> store.report(target.id, clientReportId, reason.code, details, target.eventId) },
                onFinish = { outcome ->
                    reporting = null
                    when (outcome) {
                        is DropReportOutcome.Sent -> afterReport(outcome.hiddenSegmentIds)
                        DropReportOutcome.Gone -> afterReport(listOf(target.id))
                        else -> Unit
                    }
                },
            )
        }

        pendingDelete?.let { target ->
            AlertDialog(
                onDismissRequest = { pendingDelete = null },
                title = { Text(if (target is PendingDelete.Event) "Delete this event?" else "Delete this drop?") },
                text = {
                    Text(if (target is PendingDelete.Event) "Its drops go with it." else "It's removed for everyone.")
                },
                confirmButton = {
                    TextButton(onClick = {
                        pendingDelete = null
                        when (target) {
                            is PendingDelete.Drop -> {
                                store.deleteDropInBackground(target.segment.id, target.segment.eventId)
                                // The ring's own list shrinks with the store; the clamp above keeps `seg` valid.
                            }
                            is PendingDelete.Event -> scope.launch {
                                store.deleteEvent(target.id)
                                close()
                            }
                        }
                    }) { Text("Delete") }
                },
                dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("Cancel") } },
            )
        }
    }
}

private fun titleOf(route: ViewerRoute, people: List<DropPerson>, events: List<DropEvent>): String = when (route) {
    ViewerRoute.Mine -> "You"
    is ViewerRoute.Person -> people.firstOrNull { it.id == route.id }?.name.orEmpty()
    is ViewerRoute.Event -> events.firstOrNull { it.id == route.id }?.name.orEmpty()
}

private fun avatarOf(route: ViewerRoute, people: List<DropPerson>, events: List<DropEvent>): Uri? = when (route) {
    ViewerRoute.Mine -> null
    is ViewerRoute.Person -> people.firstOrNull { it.id == route.id }?.avatarUri
    is ViewerRoute.Event -> events.firstOrNull { it.id == route.id }?.coverUri
}

/** One ring's page: the drop, its stickers, the scrims, the progress bars and the header. */
@Composable
private fun Pane(
    route: ViewerRoute,
    title: String,
    avatar: Uri?,
    segments: List<DropSegment>,
    seg: Int,
    bars: Bars,
    progress: Float,
    hop: Hop?,
    widthPx: Float,
    paused: Boolean,
    muted: Boolean,
    onVideoReady: (String, Player) -> Unit,
    onVideoEnded: () -> Unit,
    onAuthor: (String) -> Unit,
    onTitle: (() -> Unit)?,
    /** Item 3, A2.5: a mention pill or the reshared card was tapped. */
    onChipTarget: (DropChipTarget) -> Unit,
) {
    val segment = segments.getOrNull(seg.coerceIn(0, max(0, segments.lastIndex))) ?: return
    val live = bars == Bars.LIVE
    val isEvent = route is ViewerRoute.Event
    Box(
        Modifier
            .fillMaxSize()
            .background(DropsPalette.Stage),
    ) {
        key(segment.id) {
            // `seg-next` / `seg-prev`: the next drop slides in over 220 ms.
            val enterX = remember {
                Animatable(
                    when (hop) {
                        Hop.NEXT -> widthPx
                        Hop.PREV -> -widthPx
                        null -> 0f
                    },
                )
            }
            val reduceHop = DeviceSettings.reduceMotion(LocalContext.current)
            LaunchedEffect(Unit) { enterX.animateTo(0f, if (reduceHop) snap() else tween(220, easing = Slide)) }
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer { translationX = enterX.value },
            ) {
                if (live && segment.kind == DropMediaKind.VIDEO) {
                    SegmentVideo(
                        uri = segment.mediaUri,
                        startMs = (segment.startSec * 1000).toInt(),
                        playing = !paused,
                        muted = muted,
                        onReady = { player -> onVideoReady(segment.id, player) },
                        onEnded = onVideoEnded,
                        modifier = Modifier.fillMaxSize(),
                        // The poster is the file's first frame, so it only stands in for the first 59 s window.
                        poster = if (segment.startSec == 0.0) segment.posterUri?.let(Uri::parse) else null,
                    )
                } else {
                    // Photos, and a neighbour's video as its poster (else its first frame).
                    DropPhoto(
                        uri = segment.thumbUri,
                        contentDescription = if (live) "Drop by ${segment.authorName}" else null,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
        // Item 9, A2: the top shade keeps the white bars and header legible on a white photo.
        // No bottom scrim any more: the reply bar sits on the black band, off the media.
        Box(
            Modifier
                .fillMaxWidth()
                .height(128.dp)
                .background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.55f), 0.5f to Color.Black.copy(alpha = 0.35f), 1f to Color.Transparent)),
        )
        if (segment.stickers.isNotEmpty()) StickerStage(segment.stickers, animate = live)
        // Item 3, A2.5. Only on the live drop: a neighbour's page is a still
        // preview, and a tappable pill on it would answer for the wrong drop.
        // Reshare first, so a mention over the card wins the tap.
        if (live) {
            DropReshareTarget(segment, onChipTarget, Modifier.fillMaxSize())
            DropMentionLayer(segment, onChipTarget, Modifier.fillMaxSize())
        }
        Column(
            Modifier
                .fillMaxWidth()
                .statusBarsPadding(),
        ) {
            Row(
                Modifier.padding(start = 12.dp, end = 12.dp, top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                segments.forEachIndexed { i, _ ->
                    val fill = when (bars) {
                        Bars.FULL -> 1f
                        Bars.EMPTY -> 0f
                        Bars.LIVE -> when {
                            i < seg -> 1f
                            i == seg -> progress
                            else -> 0f
                        }
                    }
                    Box(
                        Modifier
                            .weight(1f)
                            .height(2.dp)
                            .clip(CircleShape)
                            .background(DropsPalette.StageFg.copy(alpha = 0.35f)),
                    ) {
                        Box(
                            Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(fill)
                                .background(DropsPalette.Blue),
                        )
                    }
                }
            }
            Row(
                Modifier
                    .padding(start = 16.dp, end = if (isEvent) 192.dp else 112.dp, top = 12.dp)
                    .then(if (onTitle != null) Modifier.clip(CircleShape).clickable(onClickLabel = "Open profile", onClick = onTitle) else Modifier),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                DropAvatar(
                    image = avatar ?: segment.thumbUri.takeIf { segment.kind == DropMediaKind.PHOTO || segment.posterUri != null },
                    name = title,
                    modifier = Modifier
                        .size(44.dp)
                        .border(2.dp, DropsPalette.StageFg, CircleShape)
                        .clip(CircleShape),
                    fontSize = 14.sp,
                )
                Column {
                    if (isEvent) {
                        Text(title, color = DropsPalette.StageFg, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, style = HeaderShadow)
                    } else {
                        // Item 6: a person's name carries the seal and plan, over media so with a shadow.
                        com.lokips.android.ui.components.NameWithBadges(
                            title, segment.authorIsVerified, segment.authorTier,
                            style = HeaderShadow.merge(TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold)),
                            color = DropsPalette.StageFg,
                            overMedia = true,
                        )
                    }
                    val ago = formatAgo(segment.postedAtEpochMs)
                    if (isEvent) {
                        AgoHandle(ago, segment.authorHandle) { onAuthor(segment.authorHandle) }
                    } else {
                        Text(ago, color = DropsPalette.StageDim, fontSize = 14.sp, style = HeaderShadow)
                    }
                }
            }
        }
    }
}

/** The line under an event drop's name: its time, then "by @handle" (which opens the profile), every 2 s, moving down. */
@Composable
private fun AgoHandle(ago: String, handle: String, onOpen: () -> Unit) {
    var showHandle by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(DropRules.HEADER_SWAP_MS)
            showHandle = !showHandle
        }
    }
    Box(
        Modifier
            .padding(top = 2.dp)
            .height(20.dp)
            .clipToBounds(),
    ) {
        key(showHandle) {
            val enter = remember { Animatable(0f) }
            val reduceHandle = DeviceSettings.reduceMotion(LocalContext.current)
            LaunchedEffect(Unit) { enter.animateTo(1f, if (reduceHandle) snap() else tween(420, easing = EaseOutExpo)) }
            Box(
                Modifier.graphicsLayer {
                    translationY = (1f - enter.value) * -1.2f * size.height
                    alpha = enter.value
                },
            ) {
                if (showHandle) {
                    Text(
                        "by @$handle",
                        color = DropsPalette.StageFg,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = HeaderShadow,
                        modifier = Modifier.clickable(onClickLabel = "Open profile", role = Role.Button, onClick = onOpen),
                    )
                } else {
                    Text(ago, color = DropsPalette.StageDim, fontSize = 14.sp, maxLines = 1, style = HeaderShadow)
                }
            }
        }
    }
}

@Composable
private fun DropInPill(onClick: () -> Unit) {
    Box(
        Modifier
            .height(36.dp)
            .clip(CircleShape)
            .background(DropsPalette.Paper)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text("Drop in", color = DropsPalette.Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** The pink "Event drop" chip, then the event's cover and name. */
@Composable
private fun EventChip(event: DropEvent, modifier: Modifier, onClick: () -> Unit) {
    Column(
        modifier
            .widthIn(max = 192.dp)
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
            .clickable(onClickLabel = "Open all drops in ${event.name}", role = Role.Button, onClick = onClick),
        horizontalAlignment = Alignment.End,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            "Event drop",
            color = DropsPalette.Paper,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.3.sp,
            modifier = Modifier
                .background(DropsPalette.Pink, CircleShape)
                .padding(horizontal = 10.dp, vertical = 4.dp),
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            AsyncImage(
                model = event.coverUri,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(28.dp)
                    .border(2.dp, DropsPalette.Paper, CircleShape)
                    .clip(CircleShape),
            )
            Text(
                event.name,
                color = DropsPalette.Paper,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = TextStyle(shadow = androidx.compose.ui.graphics.Shadow(DropsPalette.Stage.copy(alpha = 0.6f), blurRadius = 6f)),
            )
        }
    }
}

/**
 * The heart, the reply field ("Reply to {author}" — never the event's name) and
 * send. Without [DropSegment.canReply] only the heart shows, with why.
 */
@Composable
private fun ReplyBar(
    segment: DropSegment,
    replyTo: String,
    draft: String,
    onDraft: (String) -> Unit,
    liked: Boolean,
    onLike: () -> Unit,
    onFocus: (Boolean) -> Unit,
    onSend: () -> Unit,
    onReact: (String) -> Unit,
    showReactions: Boolean,
    modifier: Modifier = Modifier,
) {
    val canSend = draft.isNotBlank()
    Column(modifier) {
        if (segment.canReply && showReactions) QuickReactionRow(onReact)
        Row(
            Modifier.padding(start = 12.dp, end = 12.dp, top = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .clickable(onClickLabel = if (liked) "Unlike drop" else "Like drop", role = Role.Button, onClick = onLike),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (liked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                    contentDescription = if (liked) "Unlike drop" else "Like drop",
                    tint = if (liked) DropsPalette.Blue else DropsPalette.StageFg,
                    modifier = Modifier.size(24.dp),
                )
            }
            if (segment.canReply) {
                BasicTextField(
                    value = draft,
                    onValueChange = onDraft,
                    singleLine = true,
                    textStyle = TextStyle(color = DropsPalette.StageFg, fontSize = 16.sp),
                    cursorBrush = SolidColor(DropsPalette.StageFg),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { onSend() }),
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp)
                        .background(DropsPalette.StageFg.copy(alpha = 0.14f), CircleShape)
                        .border(1.dp, DropsPalette.StageFg.copy(alpha = 0.28f), CircleShape)
                        .onFocusChanged { onFocus(it.isFocused) },
                    decorationBox = { field ->
                        Box(Modifier.padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                            if (draft.isEmpty()) {
                                Text("Reply to $replyTo", color = DropsPalette.StageDim, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            field()
                        }
                    },
                )
                Box(
                    Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(if (canSend) DropsPalette.Blue else DropsPalette.Silver)
                        .clickable(enabled = canSend, onClickLabel = "Send reply", role = Role.Button, onClick = onSend),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.ArrowUpward, contentDescription = "Send reply", tint = DropsPalette.Paper, modifier = Modifier.size(20.dp))
                }
            } else {
                Text(
                    if (segment.repliesOff) "Replies are off" else "Only followers can reply",
                    color = DropsPalette.StageFg,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

/**
 * The one-tap reaction row, above the reply field — the thing a drop viewer
 * was missing next to Instagram, where it is the most-used interaction after
 * simply watching.
 *
 * **It sends a reply whose body is the emoji.** There is no separate reaction
 * endpoint for drops and there does not need to be: a drop reply already goes
 * to the author privately, which is exactly what a story reaction is. So this
 * needed no migration, no new route, and nothing from the two shipped mobile
 * builds' point of view.
 *
 * The five are [QUICK_REACTIONS] — the set item 4 picked for message
 * reactions, and, as that file puts it, "the only emoji in the app's UI".
 * Instagram shows eight; copying that number would put a sixth and seventh
 * emoji into the product for decoration and break the one place that rule is
 * written down. Five that already mean something here beats eight that don't.
 *
 * It hides while the keyboard is up: the field needs the room, and someone who
 * is typing has already chosen not to tap one of these.
 */
@Composable
private fun QuickReactionRow(onReact: (String) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        QUICK_REACTIONS.forEach { (emoji, name) ->
            Box(
                Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .clickable(onClickLabel = "React with $name", role = Role.Button) { onReact(emoji) },
                contentAlignment = Alignment.Center,
            ) {
                Text(emoji, fontSize = 26.sp)
            }
        }
    }
}

/** Your drop's marks: the heart (blue, with hearts rising, once someone liked it) and the eye with its count. */
@Composable
private fun OwnMarks(likes: Int, views: Int, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .wrapContentWidth(Alignment.Start)
            .clip(CircleShape)
            .clickable(onClickLabel = "See who viewed your drop", role = Role.Button, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
            if (likes > 0) LikeRise()
            Icon(
                if (likes > 0) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                contentDescription = if (likes == 1) "1 like" else "$likes likes",
                tint = if (likes > 0) DropsPalette.Blue else DropsPalette.StageFg,
                modifier = Modifier.size(20.dp),
            )
        }
        Row(
            Modifier
                .height(44.dp)
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Outlined.Visibility, contentDescription = null, tint = DropsPalette.StageFg, modifier = Modifier.size(20.dp))
            Text("$views", color = DropsPalette.StageFg, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(end = 4.dp))
        }
    }
}

/** `.like-rise`: six small hearts drifting up from the heart, 0.3 s apart, forever. */
@Composable
private fun LikeRise() {
    val loop = rememberInfiniteTransition(label = "likeRise")
    val t by loop.animateFloat(0f, 1f, infiniteRepeatable(tween(1_800, easing = LinearEasing)), label = "rise")
    val drifts = listOf(0f, 10f, -8f, 14f, -12f, 6f)
    drifts.forEachIndexed { i, drift ->
        Icon(
            Icons.Filled.Favorite,
            contentDescription = null,
            tint = DropsPalette.Blue,
            modifier = Modifier
                .size(18.dp)
                .graphicsLayer {
                    // Each heart runs 0.3 s behind the last; up 0.4 rem in the first tenth, then to ~25 % of the screen.
                    val p = (t + 1f - i / 6f) % 1f
                    val early = 6.4.dp.toPx()
                    val scale = if (p < 0.1f) 0.35f + 3.5f * p else 0.7f + 0.25f * (p - 0.1f) / 0.9f
                    alpha = if (p < 0.1f) p / 0.1f else 1f - (p - 0.1f) / 0.9f
                    translationX = drift.dp.toPx()
                    translationY = -(if (p < 0.1f) early * (p / 0.1f) else early + (220.dp.toPx() - early) * ((p - 0.1f) / 0.9f))
                    scaleX = scale
                    scaleY = scale
                },
        )
    }
}

/** An event with no drops yet: the cover, "No drops for {name}", and a plus that opens the composer for it. */
@Composable
private fun EmptyEvent(
    event: DropEvent,
    owned: Boolean,
    /** Opens the options sheet, which holds only Delete event here (item 9, A3). */
    onMenu: () -> Unit,
    onDropIn: () -> Unit,
    onClose: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .statusBarsPadding(),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, end = 12.dp, top = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            DropInPill(onDropIn)
            Box(Modifier.weight(1f))
            if (owned) RoundIcon(Icons.Outlined.MoreHoriz, "More options", size = 44.dp, iconSize = 20.dp, onClick = onMenu)
            RoundIcon(Icons.Filled.Close, "Close", size = 44.dp, iconSize = 20.dp, modifier = Modifier.padding(start = 4.dp), onClick = onClose)
        }
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(start = 32.dp, end = 32.dp, bottom = 64.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            AsyncImage(
                model = event.coverUri,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(112.dp)
                    .border(4.dp, DropsPalette.Paper.copy(alpha = 0.8f), CircleShape)
                    .padding(4.dp)
                    .clip(CircleShape),
            )
            Text(
                "No drops for ${event.name}",
                color = DropsPalette.StageFg,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = 24.dp),
            )
            Text("Be the first to drop", color = DropsPalette.StageDim, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp))
            RoundIcon(
                Icons.Filled.Add,
                "Be the first to drop in ${event.name}",
                background = DropsPalette.Blue,
                tint = DropsPalette.Paper,
                size = 64.dp,
                iconSize = 28.dp,
                modifier = Modifier.padding(top = 24.dp),
                onClick = onDropIn,
            )
        }
    }
}

/**
 * Your drop's "Viewed by": everyone who opened it, newest first, with a blue
 * heart by those who liked it (`GET /drops/:id/viewers`). A row opens the
 * profile; back, or a tap above the sheet, closes it.
 */
@Composable
private fun ViewersSheet(store: DropsStore, segment: DropSegment, onClose: () -> Unit, onOpenProfile: (String) -> Unit) {
    var viewers by remember(segment.id) { mutableStateOf<List<DropViewerEntry>?>(null) }
    var failed by remember(segment.id) { mutableStateOf(false) }
    LaunchedEffect(segment.id) {
        val loaded = store.viewers(segment.id)
        if (loaded == null) failed = true else viewers = loaded
    }
    // Inside the dialog's content, so it wins over the viewer's own back (which closes the drop).
    BackHandler(onBack = onClose)
    val swallow = remember { MutableInteractionSource() }
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .background(DropsPalette.Stage.copy(alpha = 0.4f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onClose),
        )
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .fillMaxHeight(0.6f)
                .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                .background(DropsPalette.Paper)
                .clickable(interactionSource = swallow, indication = null) {}
                .navigationBarsPadding(),
        ) {
            Box(
                Modifier
                    .padding(top = 8.dp)
                    .align(Alignment.CenterHorizontally)
                    .size(width = 36.dp, height = 4.dp)
                    .background(DropsPalette.Line, CircleShape),
            )
            val list = viewers
            Text(
                when {
                    list == null -> "Viewed by"
                    else -> "Viewed by ${list.size} · ${list.count { it.liked }} liked"
                },
                color = DropsPalette.Ink,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp),
            )
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .background(DropsPalette.Line),
            )
            when {
                failed -> SheetNote("Couldn't load who viewed it. Try again.")
                list == null -> SheetNote("Loading…")
                list.isEmpty() -> SheetNote("No views yet.")
                else -> LazyColumn(Modifier.weight(1f)) {
                    items(list, key = { it.id }) { viewer ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable(onClickLabel = "Open profile", role = Role.Button) { onOpenProfile(viewer.handle) }
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            DropAvatar(viewer.avatarUri, viewer.name, Modifier.size(40.dp).clip(CircleShape), fontSize = 14.sp)
                            Column(Modifier.weight(1f)) {
                                com.lokips.android.ui.components.NameWithBadges(
                                    viewer.name, viewer.isVerified, viewer.tier,
                                    style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold),
                                    color = DropsPalette.Ink,
                                )
                                Text("@${viewer.handle}", color = DropsPalette.Muted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            if (viewer.liked) {
                                Icon(Icons.Filled.Favorite, contentDescription = "Liked", tint = DropsPalette.Blue, modifier = Modifier.size(20.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SheetNote(text: String) {
    Text(text, color = DropsPalette.Muted, fontSize = 14.sp, modifier = Modifier.padding(16.dp))
}
