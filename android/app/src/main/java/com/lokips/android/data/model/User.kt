package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class User(
    val id: String,
    val name: String,
    val username: String,
    val email: String = "",
    val bio: String = "",

    val avatar: String? = null,
    val banner: String? = null,

    val type: UserType = UserType.INDIVIDUAL,
    val isVerified: Boolean = false,
    val verifiedAt: Long? = null,
    val isOnboarded: Boolean = false,
    val allowMessages: Boolean = false,

    val emailVerified: Boolean = false,
    val emailVerifiedAt: Long? = null,
    val phone: String? = null,
    val phoneVerified: Boolean = false,

    val joinedDate: String = "",
    val createdAt: Long = 0L,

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

    val cvPublished: Boolean = false,

    val pinnedPostId: String? = null,
    val birthday: String? = null,
    val skills: List<String> = emptyList(),
    val isPrivate: Boolean? = null,

    val whoCanMessage: String? = null,

    val hasBlockedYou: Boolean = false,
    val blockedByMe: Boolean = false,
    val isLocked: Boolean = false,

    val subscriptionTier: SubscriptionTier = SubscriptionTier.FREE,
    val subscriptionStartedAt: Long? = null,

    val followers: Int = 0,
    val following: Int = 0,
    val interests: List<String> = emptyList(),
    val followingList: List<String> = emptyList(),

    val suggestionReason: String? = null,
) {
    val hoursSinceSignup: Double
        get() {
            val now = System.currentTimeMillis().toDouble()
            return (now - createdAt.toDouble()) / 1000 / 3600
        }

    val mustVerifyPhone: Boolean
        get() = !phoneVerified && hoursSinceSignup >= 24
}

@Serializable
data class UserStub(
    val id: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    val lastDeliveredAt: Long? = null,
)

@Serializable
data class UserEnvelope(
    val user: User,
)

@Serializable
data class UserProfileEnvelope(
    val user: User,
    val hasBlockedYou: Boolean = false,
    val isLocked: Boolean = false,
)
