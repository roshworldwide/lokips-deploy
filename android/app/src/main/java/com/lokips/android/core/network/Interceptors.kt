package com.lokips.android.core.network

import com.lokips.android.core.auth.TokenStore
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject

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

class UnauthorizedInterceptor @Inject constructor(
    private val tokenStore: TokenStore,
    private val authEventBus: AuthEventBus,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        if (response.code == 401 && !isCredentialPath(chain.request().url.encodedPath)) {
            tokenStore.clear()
            authEventBus.signalUnauthorized()
        }
        return response
    }
}

internal fun isCredentialPath(path: String): Boolean =
    CREDENTIAL_PATH.containsMatchIn(path)

private val CREDENTIAL_PATH = Regex("/auth/(login|signup|email-verify|forgot|reset)")
