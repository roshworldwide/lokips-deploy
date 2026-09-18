package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.UploadResponse
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class UploadRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun upload(bytes: ByteArray, filename: String, mime: String): UploadResponse =
        apiCall(json) {
            val body = bytes.toRequestBody(mime.toMediaTypeOrNull())
            val part = MultipartBody.Part.createFormData("file", filename, body)
            api.upload(part)
        }

}
