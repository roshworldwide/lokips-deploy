package com.lokips.android.core.network

import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import retrofit2.HttpException
import java.io.IOException

@Serializable
data class FieldError(
    val path: String = "",
    val message: String = "",
)

@Serializable
data class ApiErrorEnvelope(
    val error: String? = null,
    val message: String? = null,
    val statusCode: Int? = null,
    val details: List<FieldError>? = null,
    val requestId: String? = null,
)

suspend fun <T> apiCall(json: Json, block: suspend () -> T): T =
    try {
        block()
    } catch (e: HttpException) {
        throw e.toApiError(json)
    } catch (e: IOException) {
        throw ApiError.Network(e)
    } catch (e: SerializationException) {
        throw ApiError.Decoding(e)
    }

private fun HttpException.toApiError(json: Json): ApiError {
    val raw = runCatching { response()?.errorBody()?.string() }.getOrNull()
    val envelope = raw
        ?.takeIf { it.isNotBlank() }
        ?.let { runCatching { json.decodeFromString<ApiErrorEnvelope>(it) }.getOrNull() }

    val path = response()?.raw()?.request?.url?.encodedPath ?: ""
    return when (val status = code()) {
        401 -> if (isCredentialPath(path)) ApiError.InvalidCredentials else ApiError.Unauthorized
        403 -> ApiError.Forbidden(envelope?.message ?: "Forbidden")
        404 -> ApiError.NotFound(envelope?.message)
        409 -> ApiError.Conflict(envelope?.message ?: "Conflict")
        400 -> {
            val details = envelope?.details
            if (!details.isNullOrEmpty()) ApiError.Validation(details)
            else ApiError.Server(400, envelope?.message ?: "Bad request", envelope?.requestId)
        }
        429 -> ApiError.RateLimited(response()?.headers()?.get("Retry-After")?.toLongOrNull())
        else -> ApiError.Server(status, envelope?.message ?: "Server error", envelope?.requestId)
    }
}
