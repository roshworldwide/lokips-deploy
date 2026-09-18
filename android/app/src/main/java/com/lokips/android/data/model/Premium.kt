package com.lokips.android.data.model

import kotlinx.serialization.Serializable

@Serializable
data class PremiumStatus(
    val tier: SubscriptionTier,
    val startedAt: Long? = null,
    val renewsAt: Long? = null,
)

@Serializable
data class SubscribePayload(
    val tier: SubscriptionTier,
    val plan: String? = null,
    val period: String? = null,
)
