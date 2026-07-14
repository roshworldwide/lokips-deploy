package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Order / payment types defined inside iOS `PaymentsService.swift` (mirror the
 * backend payment envelope). Shared by Premium, Job-credits, and Ads purchase
 * flows — all three go through `POST /payments/orders` (or their own buy
 * endpoint) and return an [OrderResponse].
 */

/** One order row. `status` is one of created | paid | failed | refunded. */
@Serializable
data class PaymentOrder(
    val id: String,
    val kind: String,
    val amountInr: Int,
    val currency: String,
    val status: String,
)

/** Razorpay handoff — present only when the order isn't already `paid` (prod). */
@Serializable
data class RazorpayHandoff(
    val keyId: String? = null,
    val orderId: String? = null,
    val amount: Int,
    val currency: String,
)

/**
 * Returned by the purchase endpoints (`/premium/subscribe`,
 * `/me/job-credits/buy`, `/payments/orders`). In dev (`PAYMENTS_ENABLED=false`)
 * the order comes back already `paid` and `razorpay` is null.
 */
@Serializable
data class OrderResponse(
    val order: PaymentOrder,
    val razorpay: RazorpayHandoff? = null,
)

/** `{ order }` — shape of `GET /payments/orders/:id`. */
@Serializable
data class OrderEnvelope(
    val order: PaymentOrder,
)

/** Body for `POST /payments/orders`. `ref` is a free-form string map. */
@Serializable
data class CreateOrderBody(
    val kind: String,
    val ref: Map<String, String> = emptyMap(),
)
