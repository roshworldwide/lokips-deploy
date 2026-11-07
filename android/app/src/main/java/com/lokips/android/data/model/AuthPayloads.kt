package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Request / response payloads that live inside iOS `AuthService.swift` (not in
 * Models/). Ported verbatim — same field names, same optionality. These are the
 * bodies the `/auth/` and `/users/me` endpoints accept and the small wrappers
 * they return.
 */

/** Body for `POST /auth/signup`. */
@Serializable
data class SignUpPayload(
    val name: String,
    val username: String,
    val email: String,
    val password: String,
    val type: UserType = UserType.INDIVIDUAL,
    val interests: List<String> = emptyList(),
    /**
     * Refer & User Fest C3. The code `ReferInviteStore` is holding, or null.
     *
     * `explicitNulls = false` on the shared `Json` (AppModule) keeps a null
     * out of the body entirely, which matters: `auth.routes.ts` parses with
     * Zod `.strict()`.
     */
    val inviteCode: String? = null,
)

/** Body for `POST /auth/login`. The backend accepts email OR username on `identifier`. */
@Serializable
data class SignInPayload(
    val identifier: String,
    val password: String,
)

/** `{ token, user }` — returned by login (and by a confirmed pending signup). */
@Serializable
data class AuthResponse(
    val token: String,
    val user: User,
)

/**
 * What `POST /auth/login` answers: `{ token, user }`, or — when the account has
 * two-step verification on — `{ challenge: "two_step", challengeId }` and no
 * session yet. Decoding that into [AuthResponse] fails, which is how an account
 * with two-step on could not log in at all.
 */
@Serializable
data class LoginAnswerDto(
    val token: String? = null,
    val user: User? = null,
    val challenge: String? = null,
    val challengeId: String? = null,
)

/** Body for `POST /auth/login/two-step`: a 6-digit [code] or one [backupCode]. */
@Serializable
data class TwoStepLoginBody(
    val challengeId: String,
    val code: String? = null,
    val backupCode: String? = null,
)

/** `GET /auth/config` (public): what the login screen may offer. */
@Serializable
data class AuthConfigDto(val passkeys: Boolean = false)

/**
 * `201` from `POST /auth/signup`. The account is NOT created yet — the backend
 * only reserves the name/email for 24h and emails a 6-digit code. There is no
 * token and no user until `email-verify/confirm` succeeds, which is what stops an
 * abandoned signup from permanently burning a username.
 *
 * `devCode` is echoed by non-production backends only.
 */
@Serializable
data class SignUpPendingResponse(
    val pending: Boolean = true,
    val email: String = "",
    val expiresAt: Long? = null,
    val devCode: String? = null,
)

/**
 * `POST /auth/email-verify/confirm`. Two shapes on the wire:
 *  - a pending signup was confirmed → `{ ok, token, user }`; the account is
 *    created right here and this is where the client gets its session;
 *  - an existing user re-verifying their email → `{ ok }` only.
 * `token`/`user` are therefore OPTIONAL.
 */
@Serializable
data class EmailVerifyConfirmResponse(
    val ok: Boolean = true,
    val token: String? = null,
    val user: User? = null,
) {
    /** The `{ ok, token, user }` branch — a brand-new account was just created. */
    val session: AuthResponse? get() = token?.let { t -> user?.let { AuthResponse(t, it) } }
}

/**
 * Body for `PATCH /users/me`. All fields optional — only set what's changing.
 * Mirrors iOS `UpdateProfilePayload`. Nulls are dropped by the serializer
 * (`Json { explicitNulls = false }`) so unset fields aren't sent.
 */
@Serializable
data class UpdateProfilePayload(
    val name: String? = null,
    val bio: String? = null,
    val avatar: String? = null,
    val banner: String? = null,
    val tagline: String? = null,
    val industry: String? = null,
    val companySize: String? = null,
    val country: String? = null,
    val city: String? = null,
    val address: String? = null,
    val description: String? = null,
    val currentRole: String? = null,
    val professionalCompany: String? = null,
    val companyLink: String? = null,
    val website: String? = null,
    val location: String? = null,
    val phone: String? = null,
    val phoneVerified: Boolean? = null,
    val birthday: String? = null,
    val skills: List<String>? = null,
    val isPrivate: Boolean? = null,
    val allowMessages: Boolean? = null,
    /** "everyone" | "following" | "followers". */
    val whoCanMessage: String? = null,
    val interests: List<String>? = null,
)

/** Body for `POST /auth/onboarding`. */
@Serializable
data class OnboardingPayload(
    val interests: List<String>,
    val follow: List<String>,
)

/** Body for `POST /auth/password-reset/request`. */
@Serializable
data class PasswordResetRequestPayload(
    val identifier: String,
)

/** Body for `POST /auth/password-reset/confirm-code`. Server emails a 6-digit code. */
@Serializable
data class PasswordResetConfirmPayload(
    val identifier: String,
    val code: String,
    /** Maps to the backend `password` field — the new password. */
    val password: String,
)

/**
 * Body for `POST /auth/change-password` — the signed-in change. The current
 * password is required even though the caller already holds a valid token, so
 * an unlocked phone can't be turned into a permanent account takeover.
 *
 * Unlike the OTP reset this does NOT revoke the caller's session, so the user
 * stays signed in on this device.
 */
@Serializable
data class ChangePasswordPayload(
    val currentPassword: String,
    val newPassword: String,
)

/** Body for `POST /auth/email-verify/request`. */
@Serializable
data class EmailVerifyRequestPayload(
    val email: String,
)

/** Body for `POST /auth/email-verify/confirm`. */
@Serializable
data class EmailVerifyConfirmPayload(
    val email: String,
    val code: String,
)

/** Body for `POST /auth/phone-verify/request`. */
@Serializable
data class PhoneVerifyRequestPayload(
    val phone: String,
)

/** Body for `POST /auth/phone-verify/confirm`. */
@Serializable
data class PhoneVerifyConfirmPayload(
    val phone: String,
    val code: String,
)
