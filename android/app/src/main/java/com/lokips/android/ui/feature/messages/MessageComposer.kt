package com.lokips.android.ui.feature.messages

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Image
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
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.lokips.android.data.model.voiceClock
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.delay
import java.io.File
import kotlin.math.log10
import kotlin.math.roundToInt

/** Item 2, A13: every composer limit in one place. */
internal object MessageLimits {
    const val PHOTO_MAX_LONG_SIDE_PX = 2160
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

/** A finished voice note, ready to send. */
class Recording(val file: File, val durationSec: Double, val waveform: List<Int>)

/** [levels] (0–100, 20 a second) cut down to [n] bars, each the loudest of its slice (A7). */
internal fun waveformBars(levels: List<Int>, n: Int = MessageLimits.VOICE_WAVEFORM_BARS): List<Int> {
    if (levels.isEmpty()) return List(n) { 0 }
    return List(n) { i ->
        val from = i * levels.size / n
        levels.subList(from, maxOf((i + 1) * levels.size / n, from + 1)).max()
    }
}

/** −50…0 dBFS → 0…100, from `MediaRecorder.maxAmplitude` (B2). */
internal fun levelOf(amplitude: Int): Int {
    if (amplitude <= 0) return 0
    val db = 20 * log10(amplitude / 32767.0)
    return ((db + 50) / 50 * 100).roundToInt().coerceIn(0, 100)
}

/** AAC-LC in .m4a, mono, 44.1 kHz, 64 kbps (A7), into `cache/voice-out/`. */
internal class VoiceRecorder(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private var file: File? = null
    private var startedAt = 0L
    private val levels = ArrayList<Int>()

    val seconds: Double get() = if (recorder == null) 0.0 else (SystemClock.elapsedRealtime() - startedAt) / 1000.0

    fun start(): Boolean = runCatching {
        val out = File(File(context.cacheDir, "voice-out").apply { mkdirs() }, "voice-${System.currentTimeMillis()}.m4a")
        @Suppress("DEPRECATION")
        val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
        r.setAudioSource(MediaRecorder.AudioSource.MIC)
        r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        r.setAudioChannels(1)
        r.setAudioSamplingRate(44_100)
        r.setAudioEncodingBitRate(64_000)
        r.setOutputFile(out.path)
        r.prepare()
        r.start()
        recorder = r
        file = out
        levels.clear()
        startedAt = SystemClock.elapsedRealtime()
        true
    }.getOrDefault(false)

    fun sample() {
        recorder?.let { levels += levelOf(runCatching { it.maxAmplitude }.getOrDefault(0)) }
    }

    /** Stops. [keep] false (cancelled), under a second, or a recorder error → nothing, and the file is gone. */
    fun stop(keep: Boolean): Recording? {
        val r = recorder ?: return null
        val secs = seconds
        recorder = null
        val ok = runCatching { r.stop() }.isSuccess
        r.release()
        val out = file ?: return null
        if (!keep || !ok || secs < MessageLimits.VOICE_MIN_SEC) {
            out.delete()
            return null
        }
        return Recording(out, secs.coerceAtMost(MessageLimits.VOICE_MAX_SEC), waveformBars(levels))
    }
}

/**
 * Item 2, A3 (`messages_composer_v2`): plus · field · camera · mic, the mic and
 * camera giving way to send while there's text. Hold the mic to record, slide
 * left to cancel, release to send. While a request is pending only text goes.
 */
// ponytail: no lock / pause / listen-back while recording — an interrupted note is kept as a draft row
// instead; add the locked row (A7) when the recorder gets a pause UI.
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
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val recorder = remember { VoiceRecorder(context) }
    var recording by remember { mutableStateOf(false) }
    var slide by remember { mutableFloatStateOf(0f) }
    var elapsed by remember { mutableStateOf(0.0) }
    var kept by remember { mutableStateOf<Recording?>(null) }
    var keptNote by remember { mutableStateOf("") }
    var hint by remember { mutableStateOf<String?>(null) }
    var hintTick by remember { mutableStateOf(0) }
    fun showHint(text: String) { hint = text; hintTick++ }
    // The mic's gesture outlives recompositions: read the latest callbacks.
    val micReady by rememberUpdatedState(ensureMic)
    val sendVoice by rememberUpdatedState(onSendVoice)
    val requestHint = "You can send photos, videos, voice messages, files and polls once $otherFirstName accepts your request."

    LaunchedEffect(hintTick) {
        if (hint != null) { delay(if (hint == requestHint) 4_000 else 2_000); hint = null }
    }
    // Levels 20 a second; the 10-minute cap stops and keeps it.
    LaunchedEffect(recording) {
        while (recording) {
            recorder.sample()
            elapsed = recorder.seconds
            if (elapsed >= MessageLimits.VOICE_MAX_SEC) {
                recording = false
                kept = recorder.stop(keep = true)
                keptNote = "Voice messages can be up to 10 minutes."
            }
            delay(50)
        }
    }
    // Going to the background mid-recording: never send it, never lose it (A7).
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP && recording) {
                recording = false
                kept = recorder.stop(keep = true)
                keptNote = "Recording stopped. Send it or delete it."
            }
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            recorder.stop(keep = false)
        }
    }

    Column(Modifier.fillMaxWidth().background(colors.background)) {
        hint?.let {
            Text(
                it,
                style = cssText(13, 18f),
                color = colors.muted,
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp),
            )
        }
        Row(
            Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 6.dp, vertical = 6.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            val note = kept
            when {
                note != null -> {
                    BarIcon(Icons.Outlined.Delete, "Delete voice message") { note.file.delete(); kept = null }
                    Text(
                        "$keptNote ${voiceClock(note.durationSec)}",
                        style = cssText(15, 20f),
                        color = colors.ink,
                        modifier = Modifier.weight(1f).padding(horizontal = 8.dp, vertical = 12.dp),
                    )
                    BlueCircle(Icons.AutoMirrored.Filled.Send, "Send") { onSendVoice(note); kept = null }
                }
                recording -> {
                    Row(Modifier.weight(1f).heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.padding(start = 12.dp).size(10.dp).alpha(if ((elapsed * 2).toInt() % 2 == 0) 1f else 0.3f).background(colors.error, CircleShape))
                        Text(
                            voiceClock(elapsed),
                            style = cssText(15, 20f),
                            color = if (elapsed >= 590) colors.error else colors.ink,
                            modifier = Modifier.padding(start = 8.dp),
                        )
                        Spacer(Modifier.weight(1f))
                        Text(
                            "‹ Slide to cancel",
                            style = cssText(15, 20f),
                            color = colors.muted,
                            modifier = Modifier.offset { IntOffset(slide.roundToInt(), 0) },
                        )
                        Spacer(Modifier.weight(1f))
                    }
                }
                else -> {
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
            if (kept == null) {
                val hasText = draft.isNotBlank()
                Crossfade(targetState = hasText && !recording, animationSpec = tween(150), label = "send-or-mic") { sendMode ->
                    if (sendMode) {
                        BlueCircle(Icons.AutoMirrored.Filled.Send, "Send", enabled = canSend, onClick = onSend)
                    } else {
                        Row(verticalAlignment = Alignment.Bottom) {
                            if (!recording) {
                                BarIcon(Icons.Outlined.PhotoCamera, "Camera", dimmed = isRequest) {
                                    if (isRequest) showHint(requestHint) else onCamera()
                                }
                            }
                            val cancelPx = with(LocalDensity.current) { 120.dp.toPx() }
                            MicCircle(
                                dimmed = isRequest,
                                modifier = Modifier.pointerInput(isRequest) {
                                    awaitEachGesture {
                                        val down = awaitFirstDown()
                                        // A tap (no hold) explains; recording starts 100 ms into a hold.
                                        val early = withTimeoutOrNull(100) { waitForUpOrCancellation() }
                                        if (isRequest) { showHint(requestHint); return@awaitEachGesture }
                                        if (early != null) { showHint("Hold to record, release to send."); return@awaitEachGesture }
                                        if (!micReady()) return@awaitEachGesture
                                        if (!recorder.start()) return@awaitEachGesture
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        recording = true
                                        slide = 0f
                                        var cancelled = false
                                        while (recording) {
                                            val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                            slide = (change.position.x - down.position.x).coerceAtMost(0f)
                                            if (slide < -cancelPx) { cancelled = true; break }
                                            if (!change.pressed) break
                                        }
                                        if (!recording) return@awaitEachGesture // the cap or ON_STOP kept it
                                        recording = false
                                        val tooShort = recorder.seconds < MessageLimits.VOICE_MIN_SEC
                                        val done = recorder.stop(keep = !cancelled)
                                        when {
                                            cancelled -> haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            done != null -> sendVoice(done)
                                            tooShort -> showHint("Hold to record, release to send.")
                                        }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BarIcon(icon: ImageVector, label: String, dimmed: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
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
private fun BlueCircle(icon: ImageVector, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(
        Modifier
            .size(44.dp)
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
private fun MicCircle(dimmed: Boolean, modifier: Modifier) {
    val colors = LokipsTheme.colors
    Box(
        modifier
            .size(44.dp)
            .alpha(if (dimmed) 0.4f else 1f)
            .semantics { contentDescription = "Record voice message" },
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

/** A9 Create poll: a question, 2–12 options that grow as you fill them, and "Allow multiple answers". */
// ponytail: no drag-to-reorder (needs a reorder helper the app doesn't have); add with the first list that needs one.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CreatePollSheet(onSend: (question: String, options: List<String>, multiple: Boolean) -> Unit, onDismiss: () -> Unit) {
    val colors = LokipsTheme.colors
    var question by remember { mutableStateOf("") }
    val options = remember { mutableStateListOf("", "", "") }
    var multiple by remember { mutableStateOf(true) }
    var confirmDiscard by remember { mutableStateOf(false) }
    val typed = question.isNotBlank() || options.any { it.isNotBlank() }
    val ready = pollReady(question, options)
    val dupes = duplicateRows(options)
    fun close() { if (typed) confirmDiscard = true else onDismiss() }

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
                    onSend(question.trim(), options.map { it.trim() }.filter { it.isNotEmpty() }, multiple)
                    onDismiss()
                }) { Text("Send", color = if (ready) colors.blue else colors.muted) }
            }
            SectionLabel("QUESTION")
            PollField(question, "Ask a question", MessageLimits.POLL_QUESTION_MAX, maxLines = 3) { question = it }
            SectionLabel("OPTIONS")
            options.forEachIndexed { i, text ->
                PollField(
                    value = text,
                    placeholder = if (i < 2) "Option ${i + 1}" else "Add an option",
                    max = MessageLimits.POLL_OPTION_MAX,
                    error = if (i in dupes) "Each option must be different." else null,
                    // Clearing a row drops it once you leave it, keeping two plus the empty last one.
                    onBlur = { if (text.isBlank() && i < options.lastIndex && options.size > 3) options.removeAt(i) },
                ) { value ->
                    options[i] = value
                    if (i == options.lastIndex && value.isNotBlank() && options.size < MessageLimits.POLL_OPTIONS_MAX) options.add("")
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
    onChange: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    val style = cssText(15, 20f)
    Column(Modifier.padding(bottom = 8.dp)) {
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.hover).padding(horizontal = 14.dp, vertical = 12.dp)) {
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
        val left = max - value.length
        when {
            error != null -> Text(error, style = cssText(13, 16f), color = colors.error, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
            left <= 20 -> Text("$left left", style = cssText(13, 16f), color = colors.muted, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        }
    }
}
