package com.lokips.android.ui.feature.messages

import android.content.Context
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.File
import java.nio.ByteBuffer
import kotlin.math.log10
import kotlin.math.roundToInt

/** A finished voice note, ready to send. */
class Recording(val file: File, val durationSec: Double, val waveform: List<Int>)

/** [levels] (0–100, 20 a second) cut down to [n] bars, each the loudest of its slice (A7). */
internal fun waveformBars(levels: List<Int>, n: Int = MessageLimits.VOICE_WAVEFORM_BARS): List<Int> {
    if (levels.isEmpty()) return List(n) { 0 }
    return List(n) { i ->
        val from = (i * levels.size / n).coerceAtMost(levels.size - 1)
        levels.subList(from, maxOf((i + 1) * levels.size / n, from + 1).coerceAtMost(levels.size)).max()
    }
}

/** −50…0 dBFS → 0…100, from `MediaRecorder.maxAmplitude` (B2). */
internal fun levelOf(amplitude: Int): Int {
    if (amplitude <= 0) return 0
    val db = 20 * log10(amplitude / 32767.0)
    return ((db + 50) / 50 * 100).roundToInt().coerceIn(0, 100)
}

/** A7: what the finger's slide from the mic means. Negative dx is left, negative dy is up, both in dp. */
internal enum class VoiceSlide { None, Cancel, Lock }

internal const val VOICE_CANCEL_DP = 120f
internal const val VOICE_LOCK_DP = 80f

internal fun voiceSlide(dxDp: Float, dyDp: Float): VoiceSlide = when {
    -dxDp > VOICE_CANCEL_DP -> VoiceSlide.Cancel
    -dyDp > VOICE_LOCK_DP -> VoiceSlide.Lock
    else -> VoiceSlide.None
}

/** A7: under a second is thrown away. */
internal fun voiceTooShort(seconds: Double): Boolean = seconds < MessageLimits.VOICE_MIN_SEC

/** The `VoicePlayer` id of the draft being listened back to. */
internal const val DRAFT_VOICE_ID = "draft"

/**
 * AAC-LC in .m4a, mono, 44.1 kHz, 64 kbps (A7), into `cache/voice-out/`. Pausing
 * closes a segment (a MediaRecorder file can't be played until it is stopped, and
 * listen-back needs that); resuming opens the next, and the segments are joined
 * with [concatM4a] when the note is sent or previewed.
 */
internal class VoiceRecorder(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private var segment: File? = null
    private var segStartedAt = 0L
    private val parts = ArrayList<File>()
    private var doneSeconds = 0.0
    private var merged: File? = null

    /** 0–100 level samples, 20 a second, for the whole note. Main thread only. */
    val levels = ArrayList<Int>()

    val isRecording: Boolean get() = recorder != null
    val seconds: Double
        get() = doneSeconds + if (recorder == null) 0.0 else (SystemClock.elapsedRealtime() - segStartedAt) / 1000.0

    private fun dir() = File(context.cacheDir, "voice-out").apply { mkdirs() }

    /** Opens the next segment. False when the mic can't be opened (another app has it). */
    fun start(): Boolean {
        if (recorder != null) return true
        val out = File(dir(), "voice-${System.currentTimeMillis()}-${parts.size}.m4a")
        @Suppress("DEPRECATION")
        val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
        val ok = runCatching {
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            r.setAudioChannels(1)
            r.setAudioSamplingRate(44_100)
            r.setAudioEncodingBitRate(64_000)
            r.setOutputFile(out.path)
            r.prepare()
            r.start()
        }.isSuccess
        if (!ok) {
            runCatching { r.release() }
            out.delete()
            return false
        }
        recorder = r
        segment = out
        segStartedAt = SystemClock.elapsedRealtime()
        return true
    }

    fun sample() {
        recorder?.let { levels += levelOf(runCatching { it.maxAmplitude }.getOrDefault(0)) }
    }

    /** Closes the current segment and keeps it. A segment too short for the encoder to finish is dropped. */
    fun pause() {
        val r = recorder ?: return
        val out = segment ?: return
        val secs = (SystemClock.elapsedRealtime() - segStartedAt) / 1000.0
        recorder = null
        segment = null
        val ok = runCatching { r.stop() }.isSuccess
        runCatching { r.release() }
        if (ok) {
            parts += out
            doneSeconds += secs
            merged?.delete()
            merged = null
        } else {
            out.delete()
        }
    }

    /** The whole note so far as one playable file (the segments joined), or null with nothing recorded. */
    fun preview(): File? {
        if (parts.isEmpty()) return null
        if (parts.size == 1) return parts[0]
        merged?.takeIf { it.exists() }?.let { return it }
        val out = File(dir(), "voice-${System.currentTimeMillis()}-merged.m4a")
        // ponytail: if joining fails the note keeps only its first segment; fine for an edge that needs a codec fault.
        val file = if (concatM4a(parts, out)) out else parts[0].also { out.delete() }
        merged = file
        return file
    }

    /**
     * Ends the note. [keep] false (cancelled or deleted), under a second, or nothing
     * recorded → null, and every file is gone.
     */
    fun finish(keep: Boolean): Recording? {
        pause()
        val total = doneSeconds
        val file = if (keep && !voiceTooShort(total)) preview() else null
        val rec = file?.let { Recording(it, total.coerceAtMost(MessageLimits.VOICE_MAX_SEC), waveformBars(levels)) }
        // The sent file stays (the upload and local playback read it); every other piece goes.
        parts.filter { it != file }.forEach { it.delete() }
        merged?.takeIf { it != file }?.delete()
        parts.clear()
        merged = null
        doneSeconds = 0.0
        levels.clear()
        return rec
    }
}

/** Joins AAC m4a files into one, shifting each by the previous ones' length. */
internal fun concatM4a(parts: List<File>, out: File): Boolean = runCatching {
    val muxer = MediaMuxer(out.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    var track = -1
    var offsetUs = 0L
    val buffer = ByteBuffer.allocate(256 * 1024)
    val info = MediaCodec.BufferInfo()
    try {
        parts.forEach { f ->
            val extractor = MediaExtractor()
            try {
                extractor.setDataSource(f.path)
                val index = (0 until extractor.trackCount).first {
                    extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
                }
                extractor.selectTrack(index)
                if (track < 0) {
                    track = muxer.addTrack(extractor.getTrackFormat(index))
                    muxer.start()
                }
                var last = 0L
                while (true) {
                    buffer.clear()
                    val size = extractor.readSampleData(buffer, 0)
                    if (size < 0) break
                    info.set(0, size, offsetUs + extractor.sampleTime, extractor.sampleFlags)
                    muxer.writeSampleData(track, buffer, info)
                    last = extractor.sampleTime
                    extractor.advance()
                }
                offsetUs += last + 23_220 // one AAC frame, 1024 samples at 44.1 kHz
            } finally {
                extractor.release()
            }
        }
    } finally {
        runCatching { if (track >= 0) muxer.stop() }
        muxer.release()
    }
    true
}.getOrDefault(false)

enum class VoicePhase { Idle, Holding, Locked, Paused }

/**
 * Everything about one voice note being made (A7): Holding (finger down) → Locked
 * (slid up; recording continues) ↔ Paused (listen back, resume or send). An
 * interruption — a call, another app taking the mic, the app going away — moves
 * Holding or Locked to Paused: the note is never sent and never lost.
 */
internal class VoiceSession(private val context: Context) {
    val recorder = VoiceRecorder(context)

    var phase by mutableStateOf(VoicePhase.Idle)
        private set
    var elapsed by mutableDoubleStateOf(0.0)
        private set
    /** Bumps with every level sample, so the live waveform recomposes. */
    var tick by mutableIntStateOf(0)
        private set
    /** Why it is paused, when it wasn't the user ("Recording stopped. Send it or delete it."). */
    var note by mutableStateOf<String?>(null)

    private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var focusRequest: AudioFocusRequest? = null
    private val onFocus = AudioManager.OnAudioFocusChangeListener { change ->
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) pause(INTERRUPTED)
    }

    /** Starts recording on touch-down. False when the mic can't be opened. */
    fun begin(): Boolean {
        if (phase != VoicePhase.Idle) return false
        if (!recorder.start()) return false
        requestFocus()
        elapsed = 0.0
        note = null
        phase = VoicePhase.Holding
        return true
    }

    fun lock() { if (phase == VoicePhase.Holding) phase = VoicePhase.Locked }

    /** Recording straight into the locked state: a tap with a screen reader on (A7). */
    fun beginLocked(): Boolean = begin().also { if (it) lock() }

    fun pause(note: String? = null) {
        if (phase != VoicePhase.Holding && phase != VoicePhase.Locked) return
        recorder.pause()
        abandonFocus()
        elapsed = recorder.seconds
        this.note = note
        phase = VoicePhase.Paused
    }

    /** Paused → recording again onto the same note. False at the cap or when the mic is busy. */
    fun resume(): Boolean {
        if (phase != VoicePhase.Paused || elapsed >= MessageLimits.VOICE_MAX_SEC) return false
        if (!recorder.start()) return false
        requestFocus()
        note = null
        phase = VoicePhase.Locked
        return true
    }

    /** One 50 ms beat while recording: a level sample (20 a second), the clock, the 10-minute cap. */
    fun beat() {
        if (phase != VoicePhase.Holding && phase != VoicePhase.Locked) return
        recorder.sample()
        elapsed = recorder.seconds
        tick++
        if (elapsed >= MessageLimits.VOICE_MAX_SEC) pause(CAP_NOTE)
    }

    /** Ends the note: the recording to send ([keep]), or null for a discard or a too-short hold. */
    fun finish(keep: Boolean): Recording? {
        abandonFocus()
        val rec = recorder.finish(keep)
        phase = VoicePhase.Idle
        elapsed = 0.0
        note = null
        return rec
    }

    fun release() { finish(keep = false) }

    private fun requestFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setOnAudioFocusChangeListener(onFocus)
                .build()
            focusRequest = request
            audio.requestAudioFocus(request)
        } else {
            @Suppress("DEPRECATION")
            audio.requestAudioFocus(onFocus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        }
    }

    private fun abandonFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            focusRequest?.let { audio.abandonAudioFocusRequest(it) }
            focusRequest = null
        } else {
            @Suppress("DEPRECATION")
            audio.abandonAudioFocus(onFocus)
        }
    }

    companion object {
        const val INTERRUPTED = "Recording stopped. Send it or delete it."
        const val CAP_NOTE = "Voice messages can be up to 10 minutes."
    }
}
