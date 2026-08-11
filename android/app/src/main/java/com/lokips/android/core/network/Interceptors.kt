package com.lokips.android.core.network

import com.lokips.android.core.auth.TokenStore
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject

/** Attaches `Authorization: Bearer <jwt>` + `Accept: application/json` (iOS HTTPClient.perform). */
class AuthInterceptor @Inject constructor(
    private val tokenStore: TokenStore,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val builder = chain.request().newBuilder()
            .header("Accept", "application/json")
        tokenStore.read()?.let { builder.header("Authorization", "Bearer $it") }
        return chain.proceed(builder.build())
    }
}

/**
 * On any 401, clears the token and broadcasts so `SessionManager` can sign out
 * globally — the side effect iOS does inside `HTTPClient.decode` before throwing
 * `.unauthorized`. The typed [ApiError.Unauthorized] is still produced by
 * [apiCall] for the immediate caller.
 */
class UnauthorizedInterceptor @Inject constructor(
    private val tokenStore: TokenStore,
    private val authEventBus: AuthEventBus,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        // A 401 from a credential endpoint means "wrong password / bad code",
        // NOT "your session expired" — it must never clear the token of the
        // account that's already signed in (wrong password while adding a
        // second account was signing the first account out).
        if (response.code == 401 && !isCredentialPath(chain.request().url.encodedPath)) {
            tokenStore.clear()
            authEventBus.signalUnauthorized()
        }
        return response
    }
}

/** Endpoints where a 401 speaks about the SUBMITTED credentials, not the session. */
internal fun isCredentialPath(path: String): Boolean =
    CREDENTIAL_PATH.containsMatchIn(path)

private val CREDENTIAL_PATH = Regex("/auth/(login|signup|email-verify|forgot|reset)")
