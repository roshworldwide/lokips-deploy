package com.lokips.android.core.network

import java.io.IOException

/**
 * Typed errors thrown by the data layer — a 1:1 port of iOS `APIError`. The
 * Fastify backend returns `{ error, message, statusCode, details?, requestId }`;
 * [apiCall] maps HTTP failures into these so call sites can pattern-match
 * (inline field errors for [Validation], bounce to /auth on [Unauthorized]).
 */
sealed class ApiError(message: String?) : Exception(message) {

    data object Unauthorized : ApiError("Your session has expired. Please sign in again.") {
        private fun readResolve(): Any = Unauthorized
    }

    data class Forbidden(val reason: String) : ApiError(reason)

    data class NotFound(val resource: String?) :
        ApiError(resource?.let { "$it not found." } ?: "Not found.")

    data class Conflict(val reason: String) : ApiError(reason)

    data class Validation(val fields: List<FieldError>) :
        ApiError(fields.firstOrNull()?.message ?: "Validation failed.")

    data class RateLimited(val retryAfterSeconds: Long?) :
        ApiError("Too many requests. Please try again shortly.")

    data class Network(val ioException: IOException) : ApiError(ioException.message ?: "Network error.")

    data class Server(val statusCode: Int, val reason: String, val requestId: String?) :
        ApiError(reason)

    data class Decoding(val reason: Throwable) : ApiError("Couldn't read the server response.")

    data object InvalidResponse : ApiError("Unexpected server response.") {
        private fun readResolve(): Any = InvalidResponse
    }
}
