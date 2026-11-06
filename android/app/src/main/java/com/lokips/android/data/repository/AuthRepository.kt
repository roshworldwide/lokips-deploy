package com.lokips.android.data.repository

import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AuthResponse
import com.lokips.android.data.model.LoginAnswerDto
import com.lokips.android.data.model.TwoStepLoginBody
import com.lokips.android.data.model.ChangePasswordPayload
import com.lokips.android.data.model.EmailVerifyConfirmPayload
import com.lokips.android.data.model.EmailVerifyConfirmResponse
import com.lokips.android.data.model.EmailVerifyRequestPayload
import com.lokips.android.data.model.OnboardingPayload
import com.lokips.android.data.model.PasswordResetConfirmPayload
import com.lokips.android.data.model.PasswordResetRequestPayload
import com.lokips.android.data.model.PhoneVerifyConfirmPayload
import com.lokips.android.data.model.PhoneVerifyRequestPayload
import com.lokips.android.data.model.SignInPayload
import com.lokips.android.data.model.SignUpPayload
import com.lokips.android.data.model.SignUpPendingResponse
import com.lokips.android.data.model.UpdateProfilePayload
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * `/auth/` + the `/users/me` participants — port of iOS `AuthService`. Dumb by
 * design: one method per call, returns the decoded body. Token persistence,
 * caching, and global sign-out side effects belong to the session/store layer.
 */
@Singleton
class AuthRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun me(): User =
        apiCall(json) { api.me().user }

    /**
     * Does this email/username belong to a registered account? Used by the
     * add-account flow to validate the identifier BEFORE asking for a password.
     */
    suspend fun exists(identifier: String): Pair<Boolean, String?> =
        apiCall(json) { api.authExists(identifier).let { it.exists to it.userId } }

    /** A session, or — with two-step verification on — a `challengeId` and no session yet (see [LoginAnswerDto]). */
    suspend fun signIn(identifier: String, password: String): LoginAnswerDto =
        apiCall(json) { api.signIn(SignInPayload(identifier, password)) }

    /** The code step of a two-step login: exactly one of [code] (6 digits) and [backupCode]. */
    suspend fun signInTwoStep(challengeId: String, code: String?, backupCode: String?): AuthResponse =
        apiCall(json) { api.signInTwoStep(TwoStepLoginBody(challengeId, code, backupCode)) }

    /** Whether the server offers passkeys (`PASSKEYS_ENABLED`). Public; false when it can't be asked. */
    suspend fun passkeysOffered(): Boolean =
        try {
            apiCall(json) { api.authConfig().passkeys }
        } catch (e: ApiError) {
            false
        }

    /** The WebAuthn request options, as the JSON text Credential Manager takes. */
    suspend fun passkeyOptions(): String = apiCall(json) { api.passkeyLoginOptions() }.toString()

    /** [assertionJson] is Credential Manager's `authenticationResponseJson`, sent as it is. A passkey never asks for the two-step code. */
    suspend fun signInWithPasskey(assertionJson: String): AuthResponse =
        apiCall(json) { api.passkeySignIn(json.parseToJsonElement(assertionJson)) }

    /**
     * Reserve the account and trigger the verification email. Returns the PENDING
     * envelope — no token, no user; the account only exists once the emailed code
     * is confirmed. `interests` are stored with the reservation and applied when
     * the user is finally created.
     */
    suspend fun signUp(
        name: String,
        username: String,
        email: String,
        password: String,
        type: UserType = UserType.INDIVIDUAL,
        interests: List<String> = emptyList(),
        inviteCode: String? = null,
    ): SignUpPendingResponse =
        apiCall(json) {
            api.signUp(SignUpPayload(name, username, email, password, type, interests, inviteCode))
        }

    suspend fun signOut() {
        apiCall(json) { api.signOut() }
    }

    /** Revoke every session on this account, this device included. */
    suspend fun signOutEverywhere() {
        apiCall(json) { api.signOutEverywhere() }
    }

    /**
     * Change the password without the OTP round trip. The caller stays signed
     * in on this device — the reset flow, which revokes every session, is for
     * people who can't supply [currentPassword].
     */
    suspend fun changePassword(currentPassword: String, newPassword: String) {
        apiCall(json) { api.changePassword(ChangePasswordPayload(currentPassword, newPassword)) }
    }

    suspend fun requestPasswordReset(identifier: String) {
        apiCall(json) { api.requestPasswordReset(PasswordResetRequestPayload(identifier)) }
    }

    suspend fun confirmPasswordReset(identifier: String, code: String, newPassword: String) {
        apiCall(json) {
            api.confirmPasswordReset(PasswordResetConfirmPayload(identifier, code, newPassword))
        }
    }

    suspend fun requestEmailVerification(email: String) {
        apiCall(json) { api.requestEmailVerification(EmailVerifyRequestPayload(email)) }
    }

    /**
     * Confirm an emailed code. When it closes a PENDING signup the response also
     * carries `{ token, user }` — the account was created by this very call — so
     * the caller must persist that session. Re-verifying an existing account
     * returns `{ ok }` only ([EmailVerifyConfirmResponse.session] == null).
     */
    suspend fun confirmEmailVerification(email: String, code: String): EmailVerifyConfirmResponse =
        apiCall(json) { api.confirmEmailVerification(EmailVerifyConfirmPayload(email, code)) }

    suspend fun requestPhoneVerification(phone: String) {
        apiCall(json) { api.requestPhoneVerification(PhoneVerifyRequestPayload(phone)) }
    }

    /** On success the server sets `phone` + `phoneVerified` and returns the user. */
    suspend fun confirmPhoneVerification(phone: String, code: String): User =
        apiCall(json) { api.confirmPhoneVerification(PhoneVerifyConfirmPayload(phone, code)).user }

    suspend fun completeOnboarding(interests: List<String>, follow: List<String>): User =
        apiCall(json) { api.completeOnboarding(OnboardingPayload(interests, follow)).user }

    /** PATCH /users/me — the auth-flow-friendly subset of profile editing. */
    suspend fun updateProfile(updates: UpdateProfilePayload): User =
        apiCall(json) { api.updateProfile(updates).user }
}
