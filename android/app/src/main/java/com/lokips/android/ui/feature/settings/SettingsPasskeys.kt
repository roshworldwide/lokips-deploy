package com.lokips.android.ui.feature.settings

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException

/**
 * The system passkey sheet (handoff item 1, B7.3), through Credential Manager.
 * It needs the activity, and it is a suspend call that must start on the main
 * thread — which is where a Compose click handler's scope already is.
 */
internal object Passkeys {
    sealed interface Outcome {
        /** [json] is `registrationResponseJson`, which goes to `POST /me/passkeys` as it is. */
        data class Ok(val json: String) : Outcome

        /** The person closed the sheet. Not an error, so nothing is said. */
        data object Cancelled : Outcome

        data object Failed : Outcome

        /** Signing in only: there is no passkey for this site on the phone to choose. */
        data object NoCredential : Outcome
    }

    /**
     * Signing in (the login screen's "Log in with a passkey"). [requestJson] is the server's
     * WebAuthn request options; on [Outcome.Ok] [Outcome.Ok.json] is `authenticationResponseJson`,
     * which goes to `POST /auth/passkey` as it is. The origin Credential Manager signs into
     * `clientDataJSON` for a native app is `android:apk-key-hash:<hash of the signing cert>`, which
     * the server has to accept next to `https://lokips.com`.
     */
    suspend fun get(activity: Activity, requestJson: String): Outcome =
        try {
            val request = GetCredentialRequest(listOf(GetPublicKeyCredentialOption(requestJson)))
            val credential = CredentialManager.create(activity).getCredential(activity, request).credential
            val json = (credential as? PublicKeyCredential)?.authenticationResponseJson
            if (json != null) Outcome.Ok(json) else Outcome.Failed
        } catch (e: GetCredentialCancellationException) {
            Outcome.Cancelled
        } catch (e: NoCredentialException) {
            Outcome.NoCredential
        } catch (e: GetCredentialException) {
            Outcome.Failed
        }

    suspend fun create(activity: Activity, requestJson: String): Outcome =
        try {
            val result = CredentialManager.create(activity)
                .createCredential(activity, CreatePublicKeyCredentialRequest(requestJson))
            val json = (result as? CreatePublicKeyCredentialResponse)?.registrationResponseJson
            if (json != null) Outcome.Ok(json) else Outcome.Failed
        } catch (e: CreateCredentialCancellationException) {
            Outcome.Cancelled
        } catch (e: CreateCredentialException) {
            Outcome.Failed
        }
}

/** The activity behind a composable's context, which may be wrapped (themes, dialogs). */
internal fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}
