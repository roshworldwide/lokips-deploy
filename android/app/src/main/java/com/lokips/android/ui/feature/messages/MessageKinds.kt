package com.lokips.android.ui.feature.messages

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import com.lokips.android.core.update.openPlayStore
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RadioButtonChecked
import androidx.compose.material.icons.outlined.CheckBoxOutlineBlank
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.voiceClock
import com.lokips.android.store.ChatDownloads
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import kotlinx.coroutines.delay
import java.io.File
import java.util.Locale

/*
 * Messages v2 bubbles (handoff 27 Oct 2026, items 2 and 4): polls, voice notes,
 * files, videos, unknown types and the reaction pill. These render for every
 * user, flag or not: iOS already sends these types, and an empty bubble is
 * what Android showed before.
 */

// ── Polls (item 2, A9) ───────────────────────────────────────────────────────

/** The viewer's next choice after tapping [optionId]: tap a chosen option to drop it; single answer moves the vote. */
internal fun Message.PollBlock.choiceAfterTap(optionId: String): List<String> {
    val mine = options.filter { it.mine }.map { it.id }
    return when {
        optionId in mine -> mine - optionId
        multiple -> mine + optionId
        else -> listOf(optionId)
    }
}

/** The poll as it reads once [ids] is the viewer's choice — the optimistic copy until the server answers. */
internal fun Message.PollBlock.withChoice(ids: List<String>): Message.PollBlock {
    val before = options.filter { it.mine }.map { it.id }.toSet()
    val after = ids.toSet()
    val voterDelta = (if (after.isNotEmpty()) 1 else 0) - (if (before.isNotEmpty()) 1 else 0)
    return copy(
        totalVoters = (totalVoters + voterDelta).coerceAtLeast(0),
        options = options.map { o ->
            val delta = (if (o.id in after) 1 else 0) - (if (o.id in before) 1 else 0)
            o.copy(mine = o.id in after, votes = (o.votes + delta).coerceAtLeast(0))
        },
    )
}

internal fun votesLabel(n: Int): String = when (n) {
    0 -> "No votes yet"
    1 -> "1 vote"
    else -> "$n votes"
}

/** A neutral card on both sides (not the blue bubble: bars and boxes need the contrast), 300 dp at most. */
@Composable
internal fun PollCard(
    poll: Message.PollBlock,
    error: String?,
    onVote: (List<String>) -> Unit,
    onViewVotes: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val shape = RoundedCornerShape(20.dp)
    Column(Modifier.widthIn(max = 300.dp)) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(colors.background)
                .border(1.dp, colors.border, shape)
                .padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Outlined.Poll, null, tint = colors.muted, modifier = Modifier.size(14.dp))
                Text("POLL", style = cssText(11, 14f, FontWeight.SemiBold, 0.08f), color = colors.muted)
            }
            Text(poll.question, style = cssText(15, 20f, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.padding(top = 6.dp))
            Text(
                if (poll.multiple) "Select one or more" else "Select one",
                style = cssText(13, 16f),
                color = colors.muted,
                modifier = Modifier.padding(top = 2.dp, bottom = 8.dp),
            )
            poll.options.forEach { option ->
                val share = if (poll.totalVoters > 0) option.votes.toFloat() / poll.totalVoters else 0f
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .clickable(enabled = !poll.closed, role = if (poll.multiple) Role.Checkbox else Role.RadioButton) {
                            onVote(poll.choiceAfterTap(option.id))
                        }
                        .semantics(mergeDescendants = true) {
                            contentDescription = "${option.text}, ${votesLabel(option.votes).lowercase(Locale.ROOT).replace("no votes yet", "no votes")}"
                            stateDescription = if (option.mine) "selected" else "not selected"
                        }
                        .padding(vertical = 6.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val icon = when {
                            poll.multiple && option.mine -> Icons.Filled.CheckBox
                            poll.multiple -> Icons.Outlined.CheckBoxOutlineBlank
                            option.mine -> Icons.Filled.RadioButtonChecked
                            else -> Icons.Outlined.RadioButtonUnchecked
                        }
                        Icon(icon, null, tint = if (option.mine) colors.blue else colors.muted, modifier = Modifier.size(20.dp))
                        Text(option.text, style = cssText(14, 19f), color = colors.ink, modifier = Modifier.weight(1f))
                        Row(horizontalArrangement = Arrangement.spacedBy((-6).dp)) {
                            option.voters.take(3).forEach { v -> UserAvatar(name = v.name.ifEmpty { v.handle }, imageUrl = v.avatarUrl, size = 18.dp) }
                        }
                        Text("${option.votes}", style = cssText(13, 16f, FontWeight.SemiBold), color = colors.muted)
                    }
                    Box(
                        Modifier
                            .padding(top = 6.dp)
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(CircleShape)
                            .background(colors.hover),
                    ) {
                        Box(
                            Modifier
                                .fillMaxWidth(share.coerceIn(0f, 1f))
                                .height(6.dp)
                                .clip(CircleShape)
                                .background(colors.blue),
                        )
                    }
                }
            }
            HorizontalDivider(color = colors.border, modifier = Modifier.padding(top = 8.dp, bottom = 8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (poll.closed) "Poll ended" else votesLabel(poll.totalVoters),
                    style = cssText(13, 16f),
                    color = colors.muted,
                )
                Text(" · ", style = cssText(13, 16f), color = colors.muted)
                Text(
                    "View votes",
                    style = cssText(13, 16f, FontWeight.SemiBold),
                    color = colors.blue,
                    modifier = Modifier.clickable(role = Role.Button, onClick = onViewVotes),
                )
            }
        }
        error?.let { Text(it, style = cssText(13, 16f), color = colors.error, modifier = Modifier.padding(top = 4.dp)) }
    }
}

/** Every option with its count and voters, newest first (`GET …/poll/votes`). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PollVotesSheet(
    poll: Message.PollBlock,
    loadVoters: suspend (optionId: String) -> List<Message.Voter>,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val voters = remember(poll.id) { mutableStateMapOf<String, List<Message.Voter>>() }
    LaunchedEffect(poll.id) {
        poll.options.filter { it.votes > 0 }.forEach { o -> voters[o.id] = runCatching { loadVoters(o.id) }.getOrDefault(emptyList()) }
    }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = colors.background) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
        ) {
            Text("Votes", style = cssText(20, 26f, FontWeight.SemiBold), color = colors.ink)
            Text(poll.question, style = cssText(15, 20f), color = colors.muted, modifier = Modifier.padding(top = 4.dp, bottom = 12.dp))
            if (poll.totalVoters == 0) {
                Text("No votes yet", style = cssText(15, 20f), color = colors.muted)
            }
            poll.options.filter { it.votes > 0 }.forEach { option ->
                Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 4.dp)) {
                    Text(option.text, style = cssText(15, 20f, FontWeight.SemiBold), color = colors.ink, modifier = Modifier.weight(1f))
                    Text(votesLabel(option.votes), style = cssText(13, 18f), color = colors.muted)
                }
                val list = voters[option.id]
                if (list == null) {
                    CircularProgressIndicator(Modifier.padding(8.dp).size(18.dp), strokeWidth = 2.dp, color = colors.muted)
                }
                list?.forEach { v ->
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        UserAvatar(name = v.name.ifEmpty { v.handle }, imageUrl = v.avatarUrl, size = 36.dp)
                        Column {
                            com.lokips.android.ui.components.NameWithBadges(
                                v.name.ifEmpty { v.handle }, v.isVerified, v.plan,
                                style = cssText(14, 19f, FontWeight.SemiBold), color = colors.ink,
                            )
                            Text("@${v.handle}", style = cssText(13, 16f), color = colors.muted, maxLines = 1)
                        }
                    }
                }
            }
        }
    }
}

// ── Voice notes (item 2, A7) ─────────────────────────────────────────────────

/**
 * One voice note plays at a time, app-wide. The file is downloaded first (the
 * voice endpoint needs the app's auth), so this plays a local file.
 */
internal object VoicePlayer {
    var playingId by mutableStateOf<String?>(null)
        private set
    /** The id of the note that just played to its end: the chat starts the next unplayed one (A7). */
    var endedId by mutableStateOf<String?>(null)
        private set
    var progress by mutableFloatStateOf(0f)
        private set
    private var player: MediaPlayer? = null

    fun toggle(id: String, file: File, speed: Float, onDone: () -> Unit = {}) {
        if (playingId == id) {
            stop()
            return
        }
        stop()
        val mp = runCatching {
            MediaPlayer().apply {
                // USAGE_MEDIA: plays with the phone on silent, through the speaker or headphones (A7).
                setAudioAttributes(
                    AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build(),
                )
                setDataSource(file.absolutePath)
                prepare()
                playbackParams = playbackParams.setSpeed(speed)
                // `this@VoicePlayer`: a bare stop() inside apply is the MediaPlayer's, which left playingId set.
                setOnCompletionListener { this@VoicePlayer.stop(); endedId = id; onDone() }
                start()
            }
        }.getOrNull() ?: return
        player = mp
        playingId = id
    }

    fun clearEnded() { endedId = null }

    fun setSpeed(speed: Float) {
        player?.let { mp -> runCatching { mp.playbackParams = mp.playbackParams.setSpeed(speed) } }
    }

    fun seek(fraction: Float) {
        player?.let { mp -> mp.seekTo((mp.duration * fraction.coerceIn(0f, 1f)).toInt()) }
    }

    /** Polled by the playing bubble every 100 ms. */
    fun tick() {
        val mp = player ?: return
        progress = if (mp.duration > 0) mp.currentPosition.toFloat() / mp.duration else 0f
    }

    fun stop() {
        player?.runCatching { stop(); release() }
        player = null
        playingId = null
        progress = 0f
    }
}

private val SPEEDS = listOf(1f, 1.5f, 2f)

/** Speed and played state live on the device (prefs `lokips_voice`), for the whole app. */
internal object VoicePrefs {
    private fun prefs(context: Context) = context.getSharedPreferences("lokips_voice", Context.MODE_PRIVATE)
    fun speed(context: Context): Float = prefs(context).getFloat("speed", 1f)
    fun setSpeed(context: Context, speed: Float) = prefs(context).edit().putFloat("speed", speed).apply()
    fun played(context: Context, id: String): Boolean = id in prefs(context).getStringSet("played", emptySet()).orEmpty()
    fun markPlayed(context: Context, id: String) {
        val set = prefs(context).getStringSet("played", emptySet()).orEmpty()
        prefs(context).edit().putStringSet("played", (set + id).toSet().takeLastSafe(500)).apply()
    }

    private fun Set<String>.takeLastSafe(n: Int): Set<String> = if (size <= n) this else toList().takeLast(n).toSet()
}

/** About what a voice note weighs, from its length: the app records 64 kbps AAC, 8 000 bytes a second. */
internal fun voiceSizeEstimate(durationSec: Double): Long = (durationSec.coerceAtLeast(0.0) * 8_000).toLong()

@Composable
internal fun VoiceBubble(
    message: Message,
    voice: Message.VoiceBlock,
    isMine: Boolean,
    /**
     * Settings > Auto-download in chats says not to fetch this one by itself: the play button is a
     * download button, and one tap fetches the note and plays it.
     */
    held: Boolean = false,
    /** Downloads (once) and returns the local file, or null when it can't. */
    fetch: suspend () -> File?,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val content = if (isMine) colors.onBrand else colors.ink
    val fill = if (isMine) colors.onBrand else colors.blue
    val idle = content.copy(alpha = 0.35f)
    val playing = VoicePlayer.playingId == message.id
    var speed by remember { mutableFloatStateOf(VoicePrefs.speed(context)) }
    var played by remember(message.id) { mutableStateOf(isMine || VoicePrefs.played(context, message.id)) }
    var loading by remember { mutableStateOf(false) }
    var start by remember { mutableStateOf(false) }

    LaunchedEffect(start) {
        if (!start) return@LaunchedEffect
        start = false
        loading = true
        val file = fetch()
        loading = false
        if (file != null) {
            VoicePlayer.toggle(message.id, file, speed)
            VoicePrefs.markPlayed(context, message.id)
            played = true
        }
    }
    LaunchedEffect(playing) {
        // Playing it (also by the auto-play after the one before) counts as played.
        if (playing) played = true
        while (playing) {
            VoicePlayer.tick()
            delay(100)
        }
    }

    val progress = if (playing) VoicePlayer.progress else 0f
    val remaining = if (playing) voice.durationSec * (1 - progress) else voice.durationSec
    Row(
        Modifier
            .width(240.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(if (isMine) colors.blue else colors.hover)
            .padding(horizontal = 10.dp, vertical = 8.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = "Voice message, ${voice.durationSec.toInt()} seconds" +
                    if (held) ", tap to download" else if (played) "" else ", unplayed"
            },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(if (isMine) colors.onBrand.copy(alpha = 0.2f) else colors.background)
                .clickable(role = Role.Button, onClickLabel = if (held) "Download" else if (playing) "Pause" else "Play") {
                    if (playing) {
                        VoicePlayer.stop()
                    } else {
                        // A tap on a held note is the person asking for it: it stays downloaded, and plays.
                        if (held) ChatDownloads.mark(context, message.id)
                        start = true
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            if (loading) {
                CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = content)
            } else if (held) {
                Icon(Icons.Outlined.Download, null, tint = content, modifier = Modifier.size(22.dp))
            } else {
                Icon(if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, null, tint = content, modifier = Modifier.size(22.dp))
            }
        }
        Column(Modifier.weight(1f)) {
            Waveform(
                bars = voice.waveform,
                progress = progress,
                filled = fill,
                idle = idle,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(28.dp)
                    .pointerInput(playing) {
                        detectTapGestures { pos -> if (playing) VoicePlayer.seek(pos.x / size.width) }
                    }
                    .pointerInput(playing) {
                        // Drag along the waveform to seek (A7).
                        detectHorizontalDragGestures { change, _ ->
                            if (playing) {
                                change.consume()
                                VoicePlayer.seek(change.position.x / size.width)
                            }
                        }
                    },
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    if (held) "${voiceClock(remaining)} · ~${fileSizeLabel(voiceSizeEstimate(voice.durationSec))}" else voiceClock(remaining),
                    style = cssText(12, 16f),
                    color = content.copy(alpha = 0.8f),
                )
                if (!played && !held) Box(Modifier.size(6.dp).clip(CircleShape).background(colors.blue))
            }
        }
        Text(
            if (speed == 1f) "1x" else if (speed == 1.5f) "1.5x" else "2x",
            style = cssText(12, 16f, FontWeight.SemiBold),
            color = content,
            modifier = Modifier
                .clip(CircleShape)
                .background(content.copy(alpha = 0.12f))
                .clickable(role = Role.Button, onClickLabel = "Playback speed") {
                    speed = SPEEDS[(SPEEDS.indexOf(speed).coerceAtLeast(0) + 1) % SPEEDS.size]
                    VoicePrefs.setSpeed(context, speed)
                    VoicePlayer.setSpeed(speed)
                }
                .padding(horizontal = 8.dp, vertical = 4.dp),
        )
    }
}

/** 64 bars from 0 to 100, filled from the left as it plays. */
@Composable
internal fun Waveform(bars: List<Int>, progress: Float, filled: Color, idle: Color, modifier: Modifier = Modifier) {
    val values = bars.ifEmpty { List(32) { 20 } }
    Canvas(modifier.clearAndSetSemantics {}) {
        val gap = 2.dp.toPx()
        val w = ((size.width - gap * (values.size - 1)) / values.size).coerceAtLeast(1f)
        values.forEachIndexed { i, v ->
            val h = (size.height * (v.coerceIn(0, 100) / 100f)).coerceAtLeast(3.dp.toPx())
            val x = i * (w + gap)
            drawRoundRect(
                color = if ((i + 0.5f) / values.size <= progress) filled else idle,
                topLeft = Offset(x, (size.height - h) / 2),
                size = Size(w, h),
                cornerRadius = CornerRadius(w / 2),
            )
        }
    }
}

// ── Files (item 2, A8) ───────────────────────────────────────────────────────

/** "Physics notes…unit 3.pdf": cut in the middle so the extension stays. */
internal fun middleEllipsize(name: String, max: Int = 30): String {
    if (name.length <= max) return name
    val keep = max - 1
    val tail = keep / 2
    return name.take(keep - tail) + "…" + name.takeLast(tail)
}

internal fun fileSizeLabel(bytes: Long): String = when {
    bytes >= 1_048_576 -> String.format(Locale.getDefault(), "%.1f MB", bytes / 1_048_576.0)
    bytes >= 1_024 -> "${bytes / 1_024} KB"
    else -> "$bytes B"
}

@Composable
internal fun FileBubble(
    file: Message.FileBlock,
    caption: String,
    isMine: Boolean,
    downloading: Boolean,
    /**
     * Settings > Auto-download in chats says not to fetch this file by itself: the tile shows a
     * download glyph (the size is already on the second line) and a tap fetches and opens it.
     */
    held: Boolean = false,
    onOpen: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val content = if (isMine) colors.onBrand else colors.ink
    val removed = file.scanStatus == "removed"
    val pending = file.scanStatus == "pending"
    val ext = file.ext.uppercase(Locale.ROOT).ifEmpty { "FILE" }
    Column(
        Modifier
            .widthIn(max = 280.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(if (isMine) colors.blue else colors.hover)
            .clickable(enabled = !removed && !pending && !downloading, role = Role.Button, onClickLabel = if (held) "Download file" else "Open file", onClick = onOpen)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(
                Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(content.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center,
            ) {
                if (downloading) {
                    CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp, color = content)
                } else if (held && !removed && !pending) {
                    Icon(Icons.Outlined.Download, null, tint = content, modifier = Modifier.size(24.dp))
                } else {
                    Text(ext.take(4), style = cssText(11, 14f, FontWeight.Bold), color = content)
                }
            }
            Column(Modifier.weight(1f, fill = false)) {
                Text(
                    when {
                        removed -> "This file was removed for safety."
                        else -> middleEllipsize(file.name)
                    },
                    style = cssText(14, 19f, FontWeight.SemiBold),
                    color = content,
                    maxLines = 2,
                )
                Text(
                    if (pending) "Checking file…" else "${fileSizeLabel(file.sizeBytes)} · $ext",
                    style = cssText(12, 16f),
                    color = content.copy(alpha = 0.75f),
                )
            }
        }
        if (caption.isNotEmpty()) {
            Text(caption, style = cssText(15, 20f), color = content, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

/** Open a downloaded file in the system viewer through the app's FileProvider. */
internal fun openInViewer(context: Context, file: File, mimeType: String): Boolean {
    val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.drops", file)
    val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mimeType).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    return try {
        context.startActivity(intent)
        true
    } catch (e: ActivityNotFoundException) {
        false
    }
}

// ── Video and unknown types ──────────────────────────────────────────────────

/**
 * What a received photo, GIF or video shows until it is downloaded (Settings > Auto-download in
 * chats): a download glyph and what it is, and a tap fetches it. The server sends no size for
 * these, so the label is the kind. The app's own tokens, not media colours.
 */
@Composable
internal fun DownloadTile(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier
            .clip(shape)
            .background(colors.background)
            .border(1.dp, colors.border, shape)
            .clickable(role = Role.Button, onClickLabel = "Download $label", onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            Modifier.size(44.dp).clip(CircleShape).background(colors.hover),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Outlined.Download, null, tint = colors.ink, modifier = Modifier.size(24.dp)) }
        Text(label, style = cssText(13, 18f, FontWeight.Medium), color = colors.muted, modifier = Modifier.padding(top = 8.dp))
    }
}

/**
 * A video message: chat has no inline player, so it opens in the system player. When this phone may
 * fetch it, the tile shows the video's first frame; when Settings says not to ([held]), a download tile.
 */
@Composable
internal fun VideoTile(
    url: String,
    caption: String,
    isMine: Boolean,
    progress: Float? = null,
    held: Boolean = false,
    onDownload: () -> Unit = {},
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    Column(
        Modifier
            .width(240.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(if (isMine) colors.blue else colors.hover)
            .padding(4.dp),
    ) {
        if (held) {
            DownloadTile(label = "Video", modifier = Modifier.fillMaxWidth().height(160.dp), onClick = onDownload)
        } else Box(
            Modifier
                .fillMaxWidth()
                .height(160.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(Color.Black)
                .clickable(role = Role.Button, onClickLabel = "Play video") {
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), "video/*").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                },
            contentAlignment = Alignment.Center,
        ) {
            if (progress != null) {
                // A10: the ring on the media while it uploads.
                CircularProgressIndicator(
                    progress = { progress.coerceIn(0.03f, 1f) },
                    color = colors.blue,
                    trackColor = Color.White.copy(alpha = 0.3f),
                    modifier = Modifier.size(44.dp),
                )
            } else {
                // The first frame (coil-video is registered in LokipsApplication), under the play glyph.
                AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
                Icon(Icons.Filled.PlayArrow, "Video", tint = Color.White, modifier = Modifier.size(44.dp))
            }
        }
        if (caption.isNotEmpty()) {
            Text(caption, style = cssText(15, 20f), color = if (isMine) colors.onBrand else colors.ink, modifier = Modifier.padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 4.dp))
        }
    }
}

/** A type this build doesn't draw (item 2, A12): a grey system line, never a crash. */
@Composable
internal fun UnknownTypeLine() {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    Column(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text("This message needs the latest version of Lokips.", style = cssText(13, 18f), color = colors.muted, textAlign = TextAlign.Center)
        Text(
            "Update",
            style = cssText(13, 18f, FontWeight.SemiBold),
            color = colors.blue,
            modifier = Modifier
                .padding(top = 2.dp)
                .clickable(role = Role.Button) { openPlayStore(context) }
                .padding(horizontal = 12.dp, vertical = 6.dp),
        )
    }
}

// ── Reactions (item 4, A4) ───────────────────────────────────────────────────

/** The five quick reactions, in WhatsApp's order. The only emoji in the app's UI. */
internal val QUICK_REACTIONS = listOf(
    "👍" to "thumbs up",
    "❤️" to "red heart",
    "😂" to "face with tears of joy",
    "😮" to "face with open mouth",
    "😢" to "crying face",
)

/** Emojis compare without the variation selector (U+FE0F), as the server stores them. */
internal fun sameEmoji(a: String, b: String): Boolean = a.replace("️", "") == b.replace("️", "")

internal fun reactionName(emoji: String): String = QUICK_REACTIONS.firstOrNull { sameEmoji(it.first, emoji) }?.second ?: emoji

/** The viewer's reactions after picking [emoji]: picking your current one removes it. Optimistic copy. */
internal fun List<Message.ReactionSummary>.afterPick(emoji: String): List<Message.ReactionSummary> {
    val current = firstOrNull { it.mine }
    val removing = current != null && sameEmoji(current.emoji, emoji)
    val withoutMine = mapNotNull { r ->
        if (!r.mine) r else if (r.count > 1) r.copy(count = r.count - 1, mine = false) else null
    }
    if (removing) return withoutMine
    val existing = withoutMine.indexOfFirst { sameEmoji(it.emoji, emoji) }
    return if (existing >= 0) {
        withoutMine.mapIndexed { i, r -> if (i == existing) r.copy(count = r.count + 1, mine = true) else r }
    } else {
        withoutMine + Message.ReactionSummary(emoji, 1, true)
    }.sortedByDescending { it.count }
}

/** Up to 3 emojis, most used first, and the total from 2 up; it straddles the bubble's bottom edge. */
@Composable
internal fun ReactionPill(reactions: List<Message.ReactionSummary>, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    val total = reactions.sumOf { it.count }
    Row(
        modifier
            .height(24.dp)
            .shadow(1.dp, CircleShape)
            .clip(CircleShape)
            .background(colors.surface)
            // The chat background as a 2 dp ring, so the pill reads as cut out of the bubble.
            .border(2.dp, colors.background, CircleShape)
            .clickable(role = Role.Button, onClickLabel = "Change your reaction", onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = "Reactions: " + reactions.joinToString(", ") { "${reactionName(it.emoji)} ${it.count}" }
            }
            .padding(horizontal = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        reactions.take(3).forEach { Text(it.emoji, fontSize = 15.sp, modifier = Modifier.clearAndSetSemantics {}) }
        if (total >= 2) {
            Spacer(Modifier.width(2.dp))
            Text("$total", style = cssText(13, 16f, FontWeight.SemiBold), color = colors.muted, modifier = Modifier.clearAndSetSemantics {})
        }
    }
}

/** Keeps the reaction pill clear of the next message: it hangs 12 dp below the bubble. */
internal val ReactionPillOverhang = 14.dp
