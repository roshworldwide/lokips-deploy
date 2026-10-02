package com.lokips.android.data.repository

import com.lokips.android.core.common.MediaMetaCache
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.UploadResponse
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import javax.inject.Inject
import javax.inject.Singleton

/**
 * `POST /upload` (multipart) — port of iOS `UploadService.upload(data:…)`.
 * Returns the backend's public URL wrapper. Used by composer (image/video),
 * edit-profile (avatar/banner), and message media/doc attachments.
 *
 * The iOS `uploadImage(UIImage)` convenience (resize to 2048px + JPEG-encode)
 * is platform-specific and intentionally NOT ported — see the TODO below.
 */
@Singleton
class UploadRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /**
     * Upload arbitrary file bytes and return the decoded [UploadResponse].
     * The part name is `file` to match the backend multipart field.
     */
    suspend fun upload(bytes: ByteArray, filename: String, mime: String): UploadResponse =
        apiCall(json) {
            val body = bytes.toRequestBody(mime.toMediaTypeOrNull())
            val part = MultipartBody.Part.createFormData("file", filename, body)
            api.upload(part)
        }.also {
            // Media spec §2 — remember what this turned out to be, so
            // PostRepository can attach it when the post is actually created.
            // For images these are the server's own measurements of the bytes,
            // not a guess of ours. A response carrying no dimensions is simply
            // not recorded, and the post falls back to measuring on load.
            MediaMetaCache.remember(it)
        }

    // TODO(upload-image): port iOS `uploadImage(UIImage)` — resize a Bitmap to
    // max 2048px on its longer edge, JPEG-encode at ~0.85 quality, then call
    // upload(bytes, "upload-<ts>.jpg", "image/jpeg"). Added in a feature phase
    // (needs android.graphics.Bitmap, which this data layer deliberately avoids).
}
