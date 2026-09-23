package com.lokips.android.core.network

/**
 * Client-facing copy for a failure — never developer text.
 *
 * [ApiError] messages are already written for people ("You're offline. Check
 * your connection and try again."), so those pass through. Anything else is an
 * unexpected throwable whose message is a stack-trace fragment, a Retrofit
 * complaint, or a platform string, and must never reach a screen — those get
 * [fallback], which the call site writes for its own context.
 *
 * The one exception is [ApiError.Server]: its text comes from the backend and
 * may be an internal string, so a 5xx also falls back rather than repeating
 * whatever the server said.
 */
fun Throwable?.userMessage(fallback: String): String {
    val api = this as? ApiError ?: return fallback
    if (api is ApiError.Server && api.statusCode >= 500) return fallback
    return api.message?.takeIf { it.isNotBlank() } ?: fallback
}
