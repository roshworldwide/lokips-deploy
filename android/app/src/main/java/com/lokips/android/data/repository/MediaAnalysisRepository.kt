package com.lokips.android.data.repository

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.OFFLINE_MESSAGE
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AnalyzeMediaPayload
import com.lokips.android.data.model.MediaAnalysisResult
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.UploadMediaResponse
import com.lokips.android.data.remote.LokipsApi
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.json.Json
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import okio.BufferedSink
import okio.ForwardingSink
import okio.buffer
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Web Network media analysis — upload a video/image with an optional query and
 * get back the same Insight → Guidance → Tools shape as a text search. Port of
 * the web client (`src/lib/api/mediaAnalysis.ts`); backend contract at
 * `POST /web-network/{upload-media,analyze-media}` (dev guide §3, §5).
 */
@Singleton
class MediaAnalysisRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val api: LokipsApi,
    private val json: Json,
) {
    data class Limit(val maxBytes: Long, val maxSeconds: Int, val mimes: Set<String>, val hint: String)

    val imageLimit = Limit(5 * 1024 * 1024, 0, setOf("image/jpeg", "image/png", "image/webp"), "Max 5MB · JPG, PNG or WebP")
    val videoLimit = Limit(25 * 1024 * 1024, 60, setOf("video/mp4", "video/quicktime"), "Max 60 sec, 25MB · MP4 or MOV")

    private fun limitFor(kind: PostMediaType) = if (kind == PostMediaType.VIDEO) videoLimit else imageLimit

    // ── Consent (dev guide §9: shown once, before the first upload ever starts) ──
    private val prefs = context.getSharedPreferences("lokips_media_consent", Context.MODE_PRIVATE)
    fun hasConsent(): Boolean = prefs.contains(KEY_CONSENT)
    fun recordConsent() {
        prefs.edit().putLong(KEY_CONSENT, System.currentTimeMillis()).apply()
    }

    /** Best-effort display name via OpenableColumns; falls back to the URI's last segment. */
    fun displayName(uri: Uri): String =
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0 && !c.isNull(idx)) c.getString(idx) else null
                } else null
            }
        }.getOrNull() ?: uri.lastPathSegment ?: "file"

    /** Best-effort byte size via OpenableColumns; -1 when unknown. Also used for the chip's "x.x MB" label. */
    fun fileSize(uri: Uri): Long =
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (idx >= 0 && !c.isNull(idx)) c.getLong(idx) else null
                } else null
            }
        }.getOrNull() ?: -1L

    private fun videoDurationSeconds(uri: Uri): Int? =
        runCatching {
            MediaMetadataRetriever().use { r ->
                r.setDataSource(context, uri)
                val ms = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
                ms?.let { (it / 1000).toInt() }
            }
        }.getOrNull()

    /**
     * Validates a picked file against the limits (dev guide §2/§8 copy). Returns
     * a user-facing message, or null when the file is good to upload. The size
     * check runs first so a wrong-format file never triggers a slow duration probe.
     */
    fun validate(uri: Uri, kind: PostMediaType): String? {
        val limit = limitFor(kind)
        val mime = context.contentResolver.getType(uri)
        if (mime != null && mime !in limit.mimes) {
            return if (kind == PostMediaType.VIDEO) "Only MP4 or MOV videos work." else "Only JPG, PNG or WebP images work."
        }
        val size = fileSize(uri)
        if (size < 0) return null // size unknown — server re-checks anyway
        if (size > limit.maxBytes) {
            return if (kind == PostMediaType.VIDEO) "Video is too big. Max 25MB. Try compressing it." else "Image is too big. Max 5MB."
        }
        if (kind == PostMediaType.VIDEO) {
            val seconds = videoDurationSeconds(uri)
            if (seconds != null && seconds > limit.maxSeconds) return "Video is too long. Max 60 seconds."
        }
        return null
    }

    /**
     * Uploads the file to the 24-hour auto-delete bucket and returns its URL.
     * Reads the whole URI into memory first (same ceiling every other upload in
     * this app already accepts — posts, avatars, resumes — and these files are
     * capped at 25MB by [validate] above it).
     */
    suspend fun uploadMedia(uri: Uri, kind: PostMediaType, onProgress: (Int) -> Unit): UploadMediaResponse =
        apiCall(json) {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: throw IOException("Couldn't read file")
            val ext = if (kind == PostMediaType.VIDEO) "mp4" else "jpg"
            val mime = (context.contentResolver.getType(uri) ?: if (kind == PostMediaType.VIDEO) "video/mp4" else "image/jpeg")
                .toMediaTypeOrNull()
            val body = ProgressRequestBody(bytes.toRequestBody(mime), onProgress)
            val part = MultipartBody.Part.createFormData("file", "upload.$ext", body)
            api.uploadWebNetworkMedia(part)
        }

    /** Grok analysis + OpenAI insight + tool matching. Takes ~12-15s for video. */
    suspend fun analyzeMedia(mediaUrl: String, kind: PostMediaType, userQuery: String?): MediaAnalysisResult =
        apiCall(json) {
            api.analyzeWebNetworkMedia(AnalyzeMediaPayload(mediaUrl, kind, userQuery?.trim()?.ifBlank { null }))
        }

    /** True when the failure was "monthly limit reached" — caller shows Upgrade. */
    fun isUsageLimitError(e: Throwable): Boolean = e is ApiError.Forbidden

    /** Error → user-facing copy (dev guide §8). Never surfaces a technical string. */
    fun mediaErrorMessage(e: Throwable): String = when (e) {
        is ApiError.Forbidden -> e.reason
        is ApiError.Server -> if (e.statusCode == 400) e.reason else "Analysis failed. Try again in a moment."
        is ApiError.Network -> if (e.isOffline) OFFLINE_MESSAGE else "Upload took too long. Check your connection and try again."
        else -> "Analysis failed. Try again in a moment."
    }

    private companion object {
        const val KEY_CONSENT = "agreed_at"
    }
}

/** Wraps a [RequestBody] to report 0-100 write progress — used for the upload chip's progress bar. */
private class ProgressRequestBody(
    private val delegate: RequestBody,
    private val onProgress: (Int) -> Unit,
) : RequestBody() {
    override fun contentType(): MediaType? = delegate.contentType()
    override fun contentLength(): Long = delegate.contentLength()

    override fun writeTo(sink: BufferedSink) {
        val total = contentLength().coerceAtLeast(1)
        var written = 0L
        val countingSink = object : ForwardingSink(sink) {
            override fun write(source: Buffer, byteCount: Long) {
                super.write(source, byteCount)
                written += byteCount
                onProgress((written * 100 / total).toInt().coerceIn(0, 100))
            }
        }
        countingSink.buffer().use { delegate.writeTo(it) }
    }
}
