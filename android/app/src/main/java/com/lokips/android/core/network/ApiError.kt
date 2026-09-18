package com.lokips.android.core.network

import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

sealed class ApiError(message: String?) : Exception(message) {

    data object Unauthorized : ApiError("Your session has expired. Please sign in again.") {
        private fun readResolve(): Any = Unauthorized
    }

    data object InvalidCredentials : ApiError("Your password is incorrect. Please try again.") {
        private fun readResolve(): Any = InvalidCredentials
    }

    data class Forbidden(val reason: String) : ApiError(reason)

    data class NotFound(val resource: String?) :
        ApiError(resource?.let { "$it not found." } ?: "Not found.")

    data class Conflict(val reason: String) : ApiError(reason)

    data class Validation(val fields: List<FieldError>) :
        ApiError(fields.firstOrNull()?.message ?: "Validation failed.")

    data class RateLimited(val retryAfterSeconds: Long?) :
        ApiError("Too many requests. Please try again shortly.")

    data class Network(val ioException: IOException) : ApiError(friendlyNetworkMessage(ioException)) {
        val isOffline: Boolean get() = isOfflineCause(ioException)
    }

    data class Server(val statusCode: Int, val reason: String, val requestId: String?) :
        ApiError(reason)

    data class Decoding(val reason: Throwable) : ApiError("Couldn't read the server response.")

    data object InvalidResponse : ApiError("Unexpected server response.") {
        private fun readResolve(): Any = InvalidResponse
    }
}

const val OFFLINE_MESSAGE = "You're offline. Check your connection and try again."

internal fun isOfflineCause(e: Throwable?): Boolean = when (e) {
    null -> false
    is UnknownHostException, is ConnectException, is NoRouteToHostException -> true
    else -> isOfflineCause(e.cause)
}

internal fun friendlyNetworkMessage(e: IOException): String = when {
    isOfflineCause(e) -> OFFLINE_MESSAGE
    e is SocketTimeoutException -> "The connection timed out. Please try again."
    else -> "Couldn't reach Lokips. Please check your connection and try again."
}
