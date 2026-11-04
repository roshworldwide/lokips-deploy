package com.lokips.android.ui.feature.settings

import android.app.Activity
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.lokips.android.BuildConfig

/**
 * "Sign in with Google" through Credential Manager (handoff item 1, A6.8), used only to
 * link a Google account to the one signed in. The ID token goes to `POST /me/identities/google`,
 * where the server checks it; nothing here trusts it.
 *
 * It needs the **web** OAuth client id of the Google Cloud project the server verifies
 * against, passed as the Gradle property `GOOGLE_WEB_CLIENT_ID` (empty by default). With none,
 * [available] is false and the Connect button is not drawn.
 */
internal object GoogleIdSignIn {
    val available: Boolean get() = BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()

    sealed interface Outcome {
        data class Ok(val idToken: String) : Outcome

        /** The person closed the sheet. Not an error, so nothing is said. */
        data object Cancelled : Outcome

        /** No Google account on the phone to choose from. */
        data object NoAccount : Outcome

        data object Failed : Outcome
    }

    suspend fun idToken(activity: Activity): Outcome =
        try {
            val option = GetGoogleIdOption.Builder()
                // Every Google account on the phone, not only ones that already used Lokips.
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                .build()
            val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
            val credential = CredentialManager.create(activity).getCredential(activity, request).credential
            if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                Outcome.Ok(GoogleIdTokenCredential.createFrom(credential.data).idToken)
            } else {
                Outcome.Failed
            }
        } catch (e: GetCredentialCancellationException) {
            Outcome.Cancelled
        } catch (e: NoCredentialException) {
            Outcome.NoAccount
        } catch (e: GetCredentialException) {
            Outcome.Failed
        } catch (e: GoogleIdTokenParsingException) {
            Outcome.Failed
        }
}
