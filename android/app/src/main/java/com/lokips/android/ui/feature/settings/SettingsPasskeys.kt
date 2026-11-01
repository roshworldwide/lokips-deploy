package com.lokips.android.ui.feature.settings

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException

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
