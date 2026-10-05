package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Multipart upload response from `POST /uploads`. Mirrors the iOS
 * `HTTPClient.UploadResponse`.
 */
@Serializable
data class UploadResponse(
    val url: String,
    val filename: String? = null,
    val mimeType: String? = null,
    /**
     * Media spec §2. Present when the server could determine them: it probes
     * images from their own bytes and echoes back what the client sent for
     * video. Absent means "unknown" — never an error.
     */
    val width: Int? = null,
    val height: Int? = null,
    val duration: Double? = null,
)

/**
 * One media item's intrinsic shape, as sent to `POST /posts`.
 *
 * Media spec §2. Mirrors iOS `MediaMeta` and the web app's `MeasuredMedia`.
 */
@Serializable
data class MediaMeta(
    val width: Int,
    val height: Int,
    /** Seconds, video only. */
    val duration: Double? = null,
)

/**
 * One entry of a post's `mediaMeta` as the server SENDS it (posts, and the
 * `sharedPost` on a DM share). Decode-only and lenient — every field has a
 * default — because the array is best-effort (migration 050): an entry may be
 * null or partial, and one odd entry must not fail the whole thread or feed
 * decode. [MediaMeta] stays the strict shape the upload path sends.
 */
@Serializable
data class MediaDimensions(
    val width: Int = 0,
    val height: Int = 0,
    val duration: Double? = null,
) {
    /** Both sides known — only then is there an aspect to lay out with. */
    val isKnown: Boolean get() = width > 0 && height > 0
}
