package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class SignUpPayload(
    val name: String,
    val username: String,
    val email: String,
    val password: String,
    val type: UserType = UserType.INDIVIDUAL,
    val interests: List<String> = emptyList(),
)

@Serializable
data class SignInPayload(
    val identifier: String,
    val password: String,
)

@Serializable
data class AuthResponse(
    val token: String,
    val user: User,
)

@Serializable
data class SignUpPendingResponse(
    val pending: Boolean = true,
    val email: String = "",
    val expiresAt: Long? = null,
    val devCode: String? = null,
)

@Serializable
data class EmailVerifyConfirmResponse(
    val ok: Boolean = true,
    val token: String? = null,
    val user: User? = null,
) {
    val session: AuthResponse? get() = token?.let { t -> user?.let { AuthResponse(t, it) } }
}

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
    val whoCanMessage: String? = null,
    val interests: List<String>? = null,
)

@Serializable
data class OnboardingPayload(
    val interests: List<String>,
    val follow: List<String>,
)

@Serializable
data class PasswordResetRequestPayload(
    val identifier: String,
)

@Serializable
data class PasswordResetConfirmPayload(
    val identifier: String,
    val code: String,
    val password: String,
)

@Serializable
data class EmailVerifyRequestPayload(
    val email: String,
)

@Serializable
data class EmailVerifyConfirmPayload(
    val email: String,
    val code: String,
)

@Serializable
data class PhoneVerifyRequestPayload(
    val phone: String,
)

@Serializable
data class PhoneVerifyConfirmPayload(
    val phone: String,
    val code: String,
)
