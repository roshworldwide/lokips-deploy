package com.lokips.android.core.network

import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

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

    /** 401 from a credential endpoint (login/signup/OTP) — the submitted
     *  credentials were wrong; the viewer's session is untouched. */
    data object InvalidCredentials : ApiError("Your password is incorrect. Please try again.") {
        private fun readResolve(): Any = InvalidCredentials
    }

    /**
     * 401 `reauth_required` — "Confirm it's you" before a sensitive action
     * (`backend/src/lib/reauth.ts`). The session is perfectly alive; the server
     * is asking for the password again because this *action* needs it. Treating
     * it as an expired session is how a typo in the confirm sheet used to sign
     * the viewer out of the whole app, which is why
     * [UnauthorizedInterceptor] checks for it too.
     */
    data object ReauthRequired : ApiError("Confirm it's you.") {
        private fun readResolve(): Any = ReauthRequired
    }

    data class Forbidden(val reason: String) : ApiError(reason)

    data class NotFound(val resource: String?) :
        ApiError(resource?.let { "$it not found." } ?: "Not found.")

    data class Conflict(val reason: String) : ApiError(reason)

    data class Validation(val fields: List<FieldError>) :
        ApiError(fields.firstOrNull()?.message ?: "Validation failed.")

    data class RateLimited(val retryAfterSeconds: Long?) :
        ApiError("Too many requests. Please try again shortly.")

    /**
     * Transport failure. The message is deliberately NOT `ioException.message`:
     * OkHttp surfaces raw platform text there, so an offline cold start used to
     * show users `Unable to resolve host "api.lokips.com": No address associated
     * with hostname`. The original exception is still carried in [ioException]
     * for logging / pattern-matching.
     */
    data class Network(val ioException: IOException) : ApiError(friendlyNetworkMessage(ioException)) {
        /** True for "the device has no usable connection", as opposed to a timeout. */
        val isOffline: Boolean get() = isOfflineCause(ioException)
    }

    data class Server(val statusCode: Int, val reason: String, val requestId: String?) :
        ApiError(reason)

    data class Decoding(val reason: Throwable) : ApiError("Couldn't read the server response.")

    data object InvalidResponse : ApiError("Unexpected server response.") {
        private fun readResolve(): Any = InvalidResponse
    }
}

/** Friendly copy for "you're offline" — reused by any surface that wants the phrase. */
const val OFFLINE_MESSAGE = "You're offline. Check your connection and try again."

/**
 * True when [e] (or anything in its cause chain) means the device has no usable
 * connection — DNS lookup failed, connection refused, no route. OkHttp often
 * wraps these, hence the recursive walk.
 */
internal fun isOfflineCause(e: Throwable?): Boolean = when (e) {
    null -> false
    is UnknownHostException, is ConnectException, is NoRouteToHostException -> true
    else -> isOfflineCause(e.cause)
}

/**
 * Human copy for a transport failure. Never returns the platform message —
 * that is what produced `Unable to resolve host "api.lokips.com": No address
 * associated with hostname` in the feed's error card.
 */
internal fun friendlyNetworkMessage(e: IOException): String = when {
    isOfflineCause(e) -> OFFLINE_MESSAGE
    e is SocketTimeoutException -> "The connection timed out. Please try again."
    else -> "Couldn't reach Lokips. Please check your connection and try again."
}
