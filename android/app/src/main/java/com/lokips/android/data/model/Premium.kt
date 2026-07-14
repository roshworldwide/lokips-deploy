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
 *
 * [plan] (`individual` | `group`) and [period] (`monthly` | `yearly`) are
 * optional; the backend defaults to `individual`/`monthly` when omitted and
 * prices the order server-side accordingly.
 */
@Serializable
data class SubscribePayload(
    val tier: SubscriptionTier,
    val plan: String? = null,
    val period: String? = null,
)
