package com.lokips.android.ui.feature.messages

import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DragHandle
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.lokips.android.data.model.voiceClock
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/** Item 2, A13: every composer limit in one place. */
internal object MessageLimits {
    const val PHOTO_MAX_LONG_SIDE_PX = 2160
    const val PHOTO_JPEG_QUALITY = 80
    const val CAMERA_VIDEO_MAX_SEC = 60
    const val PICKER_MAX_ITEMS = 10
    const val VIDEO_MAX_BYTES = 200L * 1024 * 1024
    const val VIDEO_MAX_SEC = 600
    const val VOICE_MIN_SEC = 1.0
    const val VOICE_MAX_SEC = 600.0
    const val VOICE_WAVEFORM_BARS = 64
    const val FILE_MAX_BYTES = 100L * 1024 * 1024
    const val POLL_QUESTION_MAX = 200
    const val POLL_OPTIONS_MIN = 2
    const val POLL_OPTIONS_MAX = 12
    const val POLL_OPTION_MAX = 100

    /** The existing maximum for a text message (backend `body` is `max(5000)`). */
    const val CAPTION_MAX = 5000

    /** What the server stores as a video (`VIDEO_TYPES` in backend `messageMedia.ts`). */
    val VIDEO_TYPES = setOf("video/mp4", "video/quicktime", "video/x-m4v")

    /** A8, and backend `FILE_EXTENSIONS`. */
    val FILE_EXTENSIONS = setOf(
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "txt", "csv", "md",
        "zip", "jpg", "jpeg", "png", "heic", "webp", "mp3", "m4a", "wav", "mp4", "mov",
    )

    /** What the system document picker offers; the extension check above is the real gate. */
    val FILE_MIME_TYPES = arrayOf(
        "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.*",
        "application/vnd.ms-excel", "application/vnd.ms-powerpoint", "application/vnd.oasis.opendocument.*",
        "application/rtf", "text/*", "application/zip", "image/*", "audio/*", "video/mp4", "video/quicktime",
    )
}

/** A3: camera and mic show while the field holds nothing but spaces and line breaks; send takes over otherwise. */
internal fun showsSend(draft: String): Boolean = draft.isNotBlank()

/**
 * Item 2, A3 (`messages_composer_v2`): plus · field · camera · mic, the mic and
 * camera giving way to send while there's text. A7: hold the mic to record, release to
 * send, slide left to cancel, slide up to lock (then pause, listen back, resume, send).
 * While a request is pending only text goes.
 */
@Composable
internal fun ComposerV2(
    draft: String,
    canSend: Boolean,
    /** A message request either way: attachments wait for it to be accepted. */
    isRequest: Boolean,
    otherFirstName: String,
    onDraftChange: (String) -> Unit,
    onSend: () -> Unit,
    onPlus: () -> Unit,
    onCamera: () -> Unit,
    /** RECORD_AUDIO granted? If not, this asks and returns false. */
    ensureMic: () -> Boolean,
    onSendVoice: (Recording) -> Unit,
    /** True while the mic is held or locked (actually recording), false otherwise: the chat tells the other person ("is recording…"). */
    onRecordingChange: (Boolean) -> Unit,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val view = LocalView.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val session = remember { VoiceSession(context) }
    var slideX by remember { mutableFloatStateOf(0f) }
    var slideY by remember { mutableFloatStateOf(0f) }
    var hint by remember { mutableStateOf<String?>(null) }
    var hintTick by remember { mutableIntStateOf(0) }
    fun showHint(text: String) { hint = text; hintTick++ }
    // The mic's gesture outlives recompositions: read the latest callbacks.
    val micReady by rememberUpdatedState(ensureMic)
    val sendVoice by rememberUpdatedState(onSendVoice)
    val recordingChanged by rememberUpdatedState(onRecordingChange)
    val requestHint = "You can send photos, videos, voice messages, files and polls once $otherFirstName accepts your request."
    val holdHint = "Hold to record, release to send."
    val phase = session.phase
    // B3: the features are required=false, so a phone without a camera or a mic simply doesn't show the button.
    val hasCamera = remember { context.packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_CAMERA_ANY) }
    val hasMic = remember { context.packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_MICROPHONE) }

    fun confirmHaptic() {
        if (Build.VERSION.SDK_INT >= 30) view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
        else haptic.performHapticFeedback(HapticFeedbackType.LongPress)
    }
    fun rejectHaptic() {
        if (Build.VERSION.SDK_INT >= 30) view.performHapticFeedback(HapticFeedbackConstants.REJECT)
        else haptic.performHapticFeedback(HapticFeedbackType.LongPress)
    }

    LaunchedEffect(hintTick) {
        if (hint != null) { delay(if (hint == requestHint) 4_000 else 2_000); hint = null }
    }
    // "{name} is recording…" shows on the other phone only while the mic is open: held or locked, not paused.
    val recordingNow = phase == VoicePhase.Holding || phase == VoicePhase.Locked
    LaunchedEffect(recordingNow) { recordingChanged(recordingNow) }
    // Levels 20 a second, the clock, and the 10-minute cap (which pauses, locked, ready to send).
    LaunchedEffect(phase) {
        while (session.phase == VoicePhase.Holding || session.phase == VoicePhase.Locked) {
            session.beat()
            delay(50)
        }
    }
    // Going to the background mid-recording: never send it, never lose it (A7).
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) session.pause(VoiceSession.INTERRUPTED)
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            if (VoicePlayer.playingId == DRAFT_VOICE_ID) VoicePlayer.stop()
            session.release()
            recordingChanged(false)
        }
    }

    fun sendDraft() {
        VoicePlayer.stop()
        val rec = session.finish(keep = true)
        if (rec != null) sendVoice(rec) else showHint(holdHint)
    }
    fun deleteDraft() {
        VoicePlayer.stop()
        session.finish(keep = false)
    }
    fun playDraft() {
        if (VoicePlayer.playingId == DRAFT_VOICE_ID) {
            VoicePlayer.stop()
            return
        }
        scope.launch {
            val file = withContext(Dispatchers.IO) { session.recorder.preview() }
            if (file != null) VoicePlayer.toggle(DRAFT_VOICE_ID, file, VoicePrefs.speed(context))
        }
    }

    Column(Modifier.fillMaxWidth().background(colors.background)) {
        val shown = hint ?: if (phase == VoicePhase.Paused) session.note else null
        shown?.let {
            Text(
                it,
                style = cssText(13, 18f),
                color = colors.muted,
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp),
            )
        }
        Box(Modifier.fillMaxWidth()) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                when (phase) {
                    VoicePhase.Locked, VoicePhase.Paused -> LockedRow(
                        session = session,
                        onSend = ::sendDraft,
                        onDelete = ::deleteDraft,
                        onPlay = ::playDraft,
                        onResume = { VoicePlayer.stop(); session.resume() },
                    )
                    VoicePhase.Holding -> Row(Modifier.weight(1f).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier.padding(start = 12.dp).size(10.dp)
                                .alpha(if ((session.elapsed * 2).toInt() % 2 == 0) 1f else 0.3f)
                                .background(colors.error, CircleShape),
                        )
                        Text(
                            voiceClock(session.elapsed),
                            style = cssText(15, 20f),
                            color = if (session.elapsed >= 590) colors.error else colors.ink,
                            modifier = Modifier.padding(start = 8.dp),
                        )
                        Spacer(Modifier.weight(1f))
                        Text(
                            "‹ Slide to cancel",
                            style = cssText(15, 20f),
                            color = colors.muted,
                            modifier = Modifier.offset { IntOffset(slideX.roundToInt(), 0) },
                        )
                        Spacer(Modifier.weight(1f))
                    }
                    VoicePhase.Idle -> {
                        BarIcon(Icons.Outlined.Add, "Add attachment", dimmed = isRequest) {
                            if (isRequest) showHint(requestHint) else onPlus()
                        }
                        Box(
                            Modifier
                                .weight(1f)
                                .padding(horizontal = 4.dp)
                                .clip(RoundedCornerShape(20.dp))
                                .background(colors.hover)
                                .padding(horizontal = 14.dp, vertical = 11.dp),
                        ) {
                            val textStyle = cssText(15, 20f)
                            if (draft.isEmpty()) Text("Message", style = textStyle, color = colors.muted, maxLines = 1)
                            BasicTextField(
                                value = draft,
                                onValueChange = onDraftChange,
                                textStyle = textStyle.copy(color = colors.ink),
                                cursorBrush = SolidColor(colors.blue),
                                maxLines = 5,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
                if (phase == VoicePhase.Idle || phase == VoicePhase.Holding) {
                    Crossfade(targetState = showsSend(draft) && phase == VoicePhase.Idle, animationSpec = tween(150), label = "send-or-mic") { sendMode ->
                        if (sendMode) {
                            BlueCircle(Icons.AutoMirrored.Filled.Send, "Send", enabled = canSend, onClick = onSend)
                        } else {
                            Row(verticalAlignment = Alignment.Bottom) {
                                if (phase == VoicePhase.Idle && hasCamera) {
                                    BarIcon(Icons.Outlined.PhotoCamera, "Camera", dimmed = isRequest) {
                                        if (isRequest) showHint(requestHint) else onCamera()
                                    }
                                }
                                val density = LocalDensity.current
                                MicCircle(
                                    visible = hasMic,
                                    dimmed = isRequest,
                                    // TalkBack: hold-and-slide is hard, so one activation records straight into the locked row (A7).
                                    onA11yClick = {
                                        when {
                                            isRequest -> showHint(requestHint)
                                            micReady() && session.beginLocked() -> confirmHaptic()
                                        }
                                    },
                                    modifier = Modifier.pointerInput(isRequest) {
                                        awaitEachGesture {
                                            val down = awaitFirstDown()
                                            // A tap (no hold) explains; recording starts 100 ms into a hold.
                                            val early = withTimeoutOrNull(100) { waitForUpOrCancellation() }
                                            if (isRequest) { showHint(requestHint); return@awaitEachGesture }
                                            if (early != null) { showHint(holdHint); return@awaitEachGesture }
                                            if (!micReady()) return@awaitEachGesture
                                            if (!session.begin()) return@awaitEachGesture
                                            confirmHaptic()
                                            slideX = 0f
                                            slideY = 0f
                                            var outcome = VoiceSlide.None
                                            while (session.phase == VoicePhase.Holding) {
                                                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                                val dx = change.position.x - down.position.x
                                                val dy = change.position.y - down.position.y
                                                slideX = dx.coerceAtMost(0f)
                                                slideY = dy.coerceAtMost(0f)
                                                outcome = voiceSlide(dx / density.density, dy / density.density)
                                                if (outcome != VoiceSlide.None) break
                                                if (!change.pressed) break
                                                change.consume()
                                            }
                                            slideX = 0f
                                            slideY = 0f
                                            // The cap or an interruption already paused it into the locked row.
                                            if (session.phase != VoicePhase.Holding) return@awaitEachGesture
                                            when (outcome) {
                                                VoiceSlide.Lock -> session.lock()
                                                VoiceSlide.Cancel -> { session.finish(keep = false); rejectHaptic() }
                                                VoiceSlide.None -> {
                                                    val rec = session.finish(keep = true)
                                                    if (rec != null) sendVoice(rec) else showHint(holdHint)
                                                }
                                            }
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
            }
            if (phase == VoicePhase.Holding) {
                LockPill(
                    progress = (-slideY / with(LocalDensity.current) { VOICE_LOCK_DP.dp.toPx() }).coerceIn(0f, 1f),
                    modifier = Modifier.align(Alignment.TopEnd).offset(x = (-4).dp, y = (-84).dp),
                )
            }
        }
    }
}

/** The lock pill above the mic while holding (A7): a lock and an up chevron; it fills as the finger nears 80 dp. */
@Composable
private fun LockPill(progress: Float, modifier: Modifier) {
    val colors = LokipsTheme.colors
    val shape = RoundedCornerShape(24.dp)
    Column(
        modifier
            .width(40.dp)
            .height(72.dp)
            .clip(shape)
            .background(if (progress >= 1f) colors.blue else colors.surface)
            .border(1.dp, colors.border, shape),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
    ) {
        val tint = if (progress >= 1f) colors.onBrand else colors.ink
        Icon(Icons.Outlined.Lock, null, tint = tint, modifier = Modifier.size(18.dp))
        Icon(Icons.Outlined.KeyboardArrowUp, null, tint = tint, modifier = Modifier.size(20.dp))
    }
}

/** A7 locked and paused: delete · (play) · waveform and timer · red pause or blue resume · send. */
@Composable
private fun RowScope.LockedRow(
    session: VoiceSession,
    onSend: () -> Unit,
    onDelete: () -> Unit,
    onPlay: () -> Unit,
    onResume: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val paused = session.phase == VoicePhase.Paused
    val playing = VoicePlayer.playingId == DRAFT_VOICE_ID
    LaunchedEffect(playing) {
        while (playing) {
            VoicePlayer.tick()
            delay(100)
        }
    }
    BarIcon(Icons.Outlined.Delete, "Delete voice message", onClick = onDelete)
    if (paused) {
        BarIcon(if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (playing) "Pause preview" else "Play preview", onClick = onPlay)
    }
    val bars = if (paused) {
        waveformBars(session.recorder.levels, DRAFT_BARS)
    } else {
        val live = session.tick.let { session.recorder.levels.takeLast(DRAFT_BARS) }
        List((DRAFT_BARS - live.size).coerceAtLeast(0)) { 0 } + live
    }
    Waveform(
        bars = bars,
        progress = if (playing) VoicePlayer.progress else 0f,
        filled = colors.blue,
        idle = colors.ink.copy(alpha = 0.35f),
        modifier = Modifier.weight(1f).height(28.dp).padding(horizontal = 4.dp).align(Alignment.CenterVertically),
    )
    Text(
        voiceClock(session.elapsed),
        style = cssText(15, 20f),
        color = if (session.elapsed >= 590) colors.error else colors.ink,
        modifier = Modifier.padding(horizontal = 8.dp).align(Alignment.CenterVertically),
    )
    if (paused) {
        BlueCircle(Icons.Filled.Mic, "Resume recording", enabled = session.elapsed < MessageLimits.VOICE_MAX_SEC, onClick = onResume)
    } else {
        Box(
            Modifier.size(48.dp).clickable(role = Role.Button, onClick = { session.pause() }).semantics { contentDescription = "Pause recording" },
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(40.dp).background(colors.error, CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Pause, null, tint = colors.onBrand, modifier = Modifier.size(22.dp))
            }
        }
    }
    BlueCircle(Icons.AutoMirrored.Filled.Send, "Send", onClick = onSend)
}

private const val DRAFT_BARS = 40

@Composable
private fun BarIcon(icon: ImageVector, label: String, dimmed: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier
            .size(48.dp)
            .alpha(if (dimmed) 0.4f else 1f)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClickLabel = null, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, null, tint = LokipsTheme.colors.ink, modifier = Modifier.size(24.dp))
    }
}

@Composable
internal fun BlueCircle(icon: ImageVector, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .size(48.dp)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(40.dp).background(if (enabled) colors.blue else colors.blueDisabled, CircleShape),
            contentAlignment = Alignment.Center,
        ) { Icon(icon, null, tint = colors.onBrand, modifier = Modifier.size(20.dp)) }
    }
}

@Composable
private fun MicCircle(visible: Boolean, dimmed: Boolean, onA11yClick: () -> Unit, modifier: Modifier) {
    if (!visible) return
    val colors = LokipsTheme.colors
    Box(
        modifier
            .size(48.dp)
            .alpha(if (dimmed) 0.4f else 1f)
            .semantics {
                contentDescription = "Record voice message"
                onClick(label = "Record voice message") { onA11yClick(); true }
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(40.dp).background(colors.blue, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Mic, null, tint = colors.onBrand, modifier = Modifier.size(22.dp))
        }
    }
}

/** A4: Photo, Video, File, Poll and GIF. GIF is dimmed ("Coming soon") when [onGif] is null, i.e. `messages_gif_enabled` is off. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PlusSheet(
    onPhoto: () -> Unit,
    onVideo: () -> Unit,
    onFile: () -> Unit,
    onPoll: () -> Unit,
    onGif: (() -> Unit)?,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.surface) {
        Column(Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
            PlusRow(Icons.Outlined.Image, "Photo") { onDismiss(); onPhoto() }
            PlusRow(Icons.Outlined.Videocam, "Video") { onDismiss(); onVideo() }
            PlusRow(Icons.Outlined.Description, "File") { onDismiss(); onFile() }
            PlusRow(Icons.Outlined.Poll, "Poll") { onDismiss(); onPoll() }
            PlusRow(null, "GIF", comingSoon = onGif == null) { onDismiss(); onGif?.invoke() }
        }
    }
}

@Composable
private fun PlusRow(icon: ImageVector?, label: String, comingSoon: Boolean = false, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .alpha(if (comingSoon) 0.4f else 1f)
            .then(
                if (comingSoon) Modifier.semantics { contentDescription = "GIF, coming soon"; disabled() }
                else Modifier.clickable(role = Role.Button, onClick = onClick),
            )
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(colors.hover), contentAlignment = Alignment.Center) {
            if (icon != null) Icon(icon, null, tint = colors.blue, modifier = Modifier.size(20.dp))
            else Text("GIF", style = cssText(12, 16f, FontWeight.Bold), color = colors.blue)
        }
        Spacer(Modifier.width(14.dp))
        Text(label, style = cssText(16, 20f), color = colors.ink, modifier = Modifier.weight(1f))
        if (comingSoon) Text("Coming soon", style = cssText(13, 16f), color = colors.muted)
    }
}

/** Trimmed, case-folded: how two options count as the same (A9, and the server's rule). */
internal fun pollKey(text: String) = text.trim().lowercase()

/** Rows whose text repeats an earlier row's, by index. */
internal fun duplicateRows(options: List<String>): Set<Int> {
    val seen = HashSet<String>()
    return options.indices.filter { i -> pollKey(options[i]).isNotEmpty() && !seen.add(pollKey(options[i])) }.toSet()
}

internal fun pollReady(question: String, options: List<String>): Boolean {
    val filled = options.map(::pollKey).filter { it.isNotEmpty() }
    return question.isNotBlank() && filled.size >= MessageLimits.POLL_OPTIONS_MIN && filled.size == filled.toSet().size
}

/** A9: once the last row has text a new empty one appears, up to 12 rows. */
internal fun growsPollRow(rowCount: Int, lastText: String): Boolean =
    lastText.isNotBlank() && rowCount < MessageLimits.POLL_OPTIONS_MAX

/** One option row. [id] is stable across drags, so a row keeps its focus and state while it moves. */
internal data class PollRow(val id: Int, val text: String)

/**
 * The index a dragged row ends up at when it has been pulled [dy] px from [index]. [heights] are the rows'
 * heights in order; [lastMovable] is the last index it may take (the empty "Add an option" row stays last).
 * Returns the new index and the drag offset that is left over after the rows it passed.
 */
internal fun reorderTarget(index: Int, dy: Float, heights: List<Float>, lastMovable: Int): Pair<Int, Float> {
    var i = index
    var offset = dy
    while (true) {
        val down = heights.getOrNull(i + 1)
        val up = heights.getOrNull(i - 1)
        if (down != null && i + 1 <= lastMovable && offset > down / 2f) {
            offset -= down
            i++
        } else if (up != null && offset < -up / 2f) {
            offset += up
            i--
        } else {
            return i to offset
        }
    }
}

/** A9 Create poll: a question, 2–12 options that grow as you fill them and drag to reorder, and "Allow multiple answers". */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CreatePollSheet(onSend: (question: String, options: List<String>, multiple: Boolean) -> Unit, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    var question by remember { mutableStateOf("") }
    val options = remember { mutableStateListOf(PollRow(0, ""), PollRow(1, ""), PollRow(2, "")) }
    var nextId by remember { mutableIntStateOf(3) }
    var multiple by remember { mutableStateOf(true) }
    var confirmDiscard by remember { mutableStateOf(false) }
    // Row heights in px by id, and the row being dragged (its id and how far it is pulled).
    val heights = remember { HashMap<Int, Int>() }
    var dragging by remember { mutableStateOf<Int?>(null) }
    var dragY by remember { mutableFloatStateOf(0f) }
    val texts = options.map { it.text }
    val typed = question.isNotBlank() || texts.any { it.isNotBlank() }
    val ready = pollReady(question, texts)
    val dupes = duplicateRows(texts)
    fun close() { if (typed) confirmDiscard = true else onDismiss() }

    fun dragBy(id: Int, dy: Float) {
        val index = options.indexOfFirst { it.id == id }
        if (index < 0) return
        val lastMovable = if (options.last().text.isBlank()) options.lastIndex - 1 else options.lastIndex
        val (to, left) = reorderTarget(index, dragY + dy, options.map { (heights[it.id] ?: 0).toFloat() }, lastMovable)
        if (to != index) options.add(to, options.removeAt(index))
        dragY = left
    }

    ModalBottomSheet(
        onDismissRequest = ::close,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = colors.surface,
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                BarIcon(Icons.Outlined.Close, "Close") { close() }
                Text("Create poll", style = cssText(17, 22f, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f).padding(start = 8.dp))
                TextButton(enabled = ready, onClick = {
                    onSend(question.trim(), texts.map { it.trim() }.filter { it.isNotEmpty() }, multiple)
                    onDismiss()
                }) { Text("Send", color = if (ready) colors.blue else colors.muted) }
            }
            SectionLabel("QUESTION")
            PollField(question, "Ask a question", MessageLimits.POLL_QUESTION_MAX, maxLines = 3) { question = it.take(MessageLimits.POLL_QUESTION_MAX) }
            SectionLabel("OPTIONS")
            options.forEachIndexed { i, row ->
                key(row.id) {
                    val isDragging = dragging == row.id
                    val update by rememberUpdatedState(::dragBy)
                    Box(
                        Modifier
                            .onGloballyPositioned { heights[row.id] = it.size.height }
                            .zIndex(if (isDragging) 1f else 0f)
                            .graphicsLayer { translationY = if (isDragging) dragY else 0f },
                    ) {
                        PollField(
                            value = row.text,
                            placeholder = if (i < 2) "Option ${i + 1}" else "Add an option",
                            max = MessageLimits.POLL_OPTION_MAX,
                            error = if (i in dupes) "Each option must be different." else null,
                            // Clearing a row drops it once you leave it, keeping two plus the empty last one.
                            onBlur = {
                                val at = options.indexOfFirst { it.id == row.id }
                                if (at >= 0 && options[at].text.isBlank() && at < options.lastIndex && options.size > 3) options.removeAt(at)
                            },
                            handle = row.text.isNotBlank(),
                            onDragStart = { dragging = row.id; dragY = 0f },
                            onDrag = { dy -> update(row.id, dy) },
                            onDragEnd = { dragging = null; dragY = 0f },
                        ) { value ->
                            val at = options.indexOfFirst { it.id == row.id }
                            if (at >= 0) {
                                options[at] = row.copy(text = value)
                                if (at == options.lastIndex && growsPollRow(options.size, value)) {
                                    options.add(PollRow(nextId, ""))
                                    nextId++
                                }
                            }
                        }
                    }
                }
            }
            Row(
                Modifier.fillMaxWidth().padding(top = 16.dp).clip(RoundedCornerShape(12.dp)).background(colors.hover).padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Allow multiple answers", style = cssText(15, 20f), color = colors.ink, modifier = Modifier.weight(1f))
                Switch(checked = multiple, onCheckedChange = { multiple = it }, colors = SwitchDefaults.colors(checkedTrackColor = colors.blue))
            }
        }
    }

    if (confirmDiscard) {
        AlertDialog(
            onDismissRequest = { confirmDiscard = false },
            containerColor = colors.surface,
            text = { Text("Discard this poll?") },
            confirmButton = { TextButton(onClick = { confirmDiscard = false; onDismiss() }) { Text("Discard", color = colors.error) } },
            dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep editing") } },
        )
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(text, style = cssText(12, 16f, FontWeight.SemiBold), color = LokipsTheme.colors.muted, modifier = Modifier.padding(top = 16.dp, bottom = 6.dp))
}

@Composable
private fun PollField(
    value: String,
    placeholder: String,
    max: Int,
    maxLines: Int = 1,
    error: String? = null,
    onBlur: () -> Unit = {},
    /** The drag handle (≡) on the right: only a filled option row has one. */
    handle: Boolean = false,
    onDragStart: () -> Unit = {},
    onDrag: (Float) -> Unit = {},
    onDragEnd: () -> Unit = {},
    onChange: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val style = cssText(15, 20f)
    val start by rememberUpdatedState(onDragStart)
    val drag by rememberUpdatedState(onDrag)
    val end by rememberUpdatedState(onDragEnd)
    Column(Modifier.padding(bottom = 8.dp)) {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.hover).padding(start = 14.dp, end = if (handle) 4.dp else 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f).padding(vertical = 12.dp)) {
                if (value.isEmpty()) Text(placeholder, style = style, color = colors.muted)
                BasicTextField(
                    value = value,
                    onValueChange = { onChange(it.take(max).replace("\n", if (maxLines == 1) "" else "\n")) },
                    textStyle = style.copy(color = colors.ink),
                    cursorBrush = SolidColor(colors.blue),
                    singleLine = maxLines == 1,
                    maxLines = maxLines,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                    modifier = Modifier.fillMaxWidth().onFocusChanged { if (!it.isFocused) onBlur() },
                )
            }
            if (handle) {
                Box(
                    Modifier
                        .size(48.dp)
                        .pointerInput(Unit) {
                            detectDragGestures(
                                onDragStart = { start() },
                                onDragEnd = { end() },
                                onDragCancel = { end() },
                            ) { change, amount ->
                                change.consume()
                                drag(amount.y)
                            }
                        }
                        .semantics { contentDescription = "Reorder option" },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Outlined.DragHandle, null, tint = colors.muted, modifier = Modifier.size(22.dp)) }
            }
        }
        val left = max - value.length
        when {
            error != null -> Text(error, style = cssText(13, 16f), color = colors.error, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
            left <= 20 -> Text("$left left", style = cssText(13, 16f), color = colors.muted, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        }
    }
}
