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
)
