package com.lokips.android.core.network

import com.lokips.android.BuildConfig
import com.lokips.android.core.auth.TokenStore
import com.lokips.android.core.update.ForcedUpdate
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
            // The server refuses builds below ANDROID_MIN_VERSION_CODE with 426.
            .header("X-App-Platform", "android")
            .header("X-App-Build", BuildConfig.VERSION_CODE.toString())
            .header("X-App-Version", BuildConfig.VERSION_NAME)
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
        if (response.code == 401 &&
            !isCredentialPath(chain.request().url.encodedPath) &&
            !isReauthChallenge(response)
        ) {
            tokenStore.clear()
            authEventBus.signalUnauthorized()
        }
        return response
    }
}

/**
 * A 401 `reauth_required` is the server asking to confirm the password before a
 * sensitive *action* (`backend/src/lib/reauth.ts`) — the session is alive. It can
 * come from any endpoint, so a path allowlist cannot catch it; and unlike a path
 * allowlist, this leaves a genuine session expiry on those same endpoints still
 * signing out, which is what should happen.
 *
 * `peekBody` does not consume the body, so [apiCall] still reads it to build the
 * typed [ApiError.ReauthRequired] — the same trick [MaintenanceInterceptor] uses.
 */
private fun isReauthChallenge(response: Response): Boolean =
    runCatching { response.peekBody(PEEK_BYTES).string().contains(REAUTH_REQUIRED) }
        .getOrDefault(false)

private const val PEEK_BYTES = 256L

/**
 * On a 503 carrying `{"error":"MaintenanceMode"}` (the backend's global kill
 * switch, see server.ts), broadcasts so [LokipsApp] can swap the whole UI for
 * a maintenance screen instead of every call site rendering its own error.
 */
class MaintenanceInterceptor @Inject constructor(
    private val authEventBus: AuthEventBus,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        if (response.code == 503 && response.peekBody(256).string().contains("MaintenanceMode")) {
            authEventBus.signalMaintenance()
        }
        return response
    }
}

/** A 426 means this build is below the server's floor: raise the unskippable update dialog. */
class UpdateRequiredInterceptor @Inject constructor() : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        if (response.code == 426) ForcedUpdate.required.value = true
        return response
    }
}

/** Endpoints where a 401 speaks about the SUBMITTED credentials, not the session. */
internal fun isCredentialPath(path: String): Boolean =
    CREDENTIAL_PATH.containsMatchIn(path)

// users/me/(deactivate|schedule-deletion) re-verify the caller's password before
// acting; a wrong password there is "that password is wrong", not "your session
// expired" — same reasoning as the /auth/* paths below. Without this, entering
// the wrong password while deactivating signed the user out of the whole app
// instead of just showing an inline error on the dialog.
// /auth/reauth is "Confirm it's you" (Settings v2): a 401 there is `wrong_password`
// or `wrong_code` about what was just typed, never the session. Without it, one
// typo in the confirm sheet signs the viewer out of the whole app — the same bug
// the deactivate paths above were added for.
private val CREDENTIAL_PATH = Regex("/auth/(login|signup|email-verify|forgot|reset|reauth|passkey)|/users/me/(deactivate|schedule-deletion)")
