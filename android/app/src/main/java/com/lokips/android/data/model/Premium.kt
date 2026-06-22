package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/** Mirrors `GET /premium/me`. Subscription is mock — no real payment. */
@Serializable
data class PremiumStatus(
    val tier: SubscriptionTier,
    val startedAt: Long? = null,
    val renewsAt: Long? = null,
)

/**
 * Body for `POST /premium/subscribe`. `free` isn't a valid value — to
 * cancel, hit `POST /premium/cancel`.
 */
@Serializable
data class SubscribePayload(
    val tier: SubscriptionTier,
)
