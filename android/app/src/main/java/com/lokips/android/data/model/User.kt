package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the backend `publicUser(...)` serializer in
 * `backend/src/lib/serializers.ts`. Fields whose default on the backend is
 * "null" are nullable here.
 *
 * Backend sends `joinedDate` as an ISO8601 string AND `createdAt` as a
 * Unix-ms number. We keep both — `joinedDate` for display, `createdAt` for
 * math (e.g., 24-hour grace window).
 */
@Serializable
data class User(
    val id: String,
    val name: String,
    val username: String,
    val email: String,
    val bio: String,

    val avatar: String? = null,
    val banner: String? = null,

    val type: UserType,
    val isVerified: Boolean = false,
    val verifiedAt: Long? = null,
    val isOnboarded: Boolean = false,
    val allowMessages: Boolean = false,

    val emailVerified: Boolean = false,
    val emailVerifiedAt: Long? = null,
    val phone: String? = null,
    val phoneVerified: Boolean = false,

    val joinedDate: String,      // ISO8601
    val createdAt: Long,         // Unix ms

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

    val openToWork: Boolean = false,
    val isHiring: Boolean = false,
    val isPrivate: Boolean? = null,  // optional for backward-compatible decode of cached users

    val subscriptionTier: SubscriptionTier,
    val subscriptionStartedAt: Long? = null,

    val followers: Int,
    val following: Int,
    val interests: List<String>,
    val followingList: List<String>,
) {
    /** Hours since signup (used by the phone-verify 24h grace gate). */
    val hoursSinceSignup: Double
        get() {
            val now = System.currentTimeMillis().toDouble()
            return (now - createdAt.toDouble()) / 1000 / 3600
        }

    /**
     * True if the user must complete phone verification before using the app.
     * Matches the web app's PhoneVerificationBlock gate.
     */
    val mustVerifyPhone: Boolean
        get() = !phoneVerified && hoursSinceSignup >= 24
}

/**
 * Slimmer user shape returned in some embedded contexts (e.g., a notification
 * actor or a club member). Decode-only.
 */
@Serializable
data class UserStub(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
)

/**
 * Most user-returning endpoints wrap the user in `{ user: ... }`. Mirrors the
 * iOS `UserEnvelope` (defined in AuthService.swift, not the Models folder).
 */
@Serializable
data class UserEnvelope(
    val user: User,
)
