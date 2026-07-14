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
)

/** Body for `POST /auth/login`. The backend accepts email OR username on `identifier`. */
@Serializable
data class SignInPayload(
    val identifier: String,
    val password: String,
)

/** `{ token, user }` — returned by signup + login. */
@Serializable
data class AuthResponse(
    val token: String,
    val user: User,
)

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
    val description: String? = null,
    val currentRole: String? = null,
    val professionalCompany: String? = null,
    val companyLink: String? = null,
    val website: String? = null,
    val location: String? = null,
    val phone: String? = null,
    val phoneVerified: Boolean? = null,
    val openToWork: Boolean? = null,
    val isHiring: Boolean? = null,
    val isPrivate: Boolean? = null,
    val allowMessages: Boolean? = null,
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
