package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class UploadResponse(
    val url: String,
    val filename: String? = null,
    val mimeType: String? = null,
)
