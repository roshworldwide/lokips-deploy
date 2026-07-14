package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.AuthResponse
import com.lokips.android.data.model.EmailVerifyConfirmPayload
import com.lokips.android.data.model.EmailVerifyRequestPayload
import com.lokips.android.data.model.OnboardingPayload
import com.lokips.android.data.model.PasswordResetConfirmPayload
import com.lokips.android.data.model.PasswordResetRequestPayload
import com.lokips.android.data.model.PhoneVerifyConfirmPayload
import com.lokips.android.data.model.PhoneVerifyRequestPayload
import com.lokips.android.data.model.SignInPayload
import com.lokips.android.data.model.SignUpPayload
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

    suspend fun signIn(identifier: String, password: String): AuthResponse =
        apiCall(json) { api.signIn(SignInPayload(identifier, password)) }

    suspend fun signUp(
        name: String,
        username: String,
        email: String,
        password: String,
        type: UserType = UserType.INDIVIDUAL,
        interests: List<String> = emptyList(),
    ): AuthResponse =
        apiCall(json) {
            api.signUp(SignUpPayload(name, username, email, password, type, interests))
        }

    suspend fun signOut() {
        apiCall(json) { api.signOut() }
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

    suspend fun confirmEmailVerification(email: String, code: String) {
        apiCall(json) { api.confirmEmailVerification(EmailVerifyConfirmPayload(email, code)) }
    }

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
