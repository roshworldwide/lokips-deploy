package com.lokips.android.core.network

import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import retrofit2.HttpException
import java.io.IOException

/**
 * The backend's code for "confirm it's you before this action". It is put in
 * `error` as well as `code` server-side (`lib/settings.ts`) precisely so a
 * client that reads `error` first does not mistake it for a dead session.
 */
internal const val REAUTH_REQUIRED = "reauth_required"

/** Field-level validation error from a Zod rejection: `{ path, message }`. */
@Serializable
data class FieldError(
    val path: String = "",
    val message: String = "",
)

/** Backend error envelope. Parsed from non-2xx bodies to build a typed [ApiError]. */
@Serializable
data class ApiErrorEnvelope(
    val error: String? = null,
    val message: String? = null,
    val statusCode: Int? = null,
    val details: List<FieldError>? = null,
    val requestId: String? = null,
)

/**
 * Wraps a Retrofit suspend call and maps failures into typed [ApiError]s —
 * the Android mirror of iOS `HTTPClient.decode(...)`. Global 401 side effects
 * (clear token + sign-out broadcast) live in [UnauthorizedInterceptor]; here we
 * only translate the thrown error so callers can pattern-match.
 */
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
        // Three different things arrive as 401, and only the last is a dead
        // session. `reauth_required` is checked FIRST because it can come from
        // any endpoint, not just a known credential path.
        401 -> when {
            envelope?.error == REAUTH_REQUIRED -> ApiError.ReauthRequired
            // Wrong password / bad OTP is not an expired session — show the truth.
            isCredentialPath(path) -> ApiError.InvalidCredentials
            else -> ApiError.Unauthorized
        }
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
