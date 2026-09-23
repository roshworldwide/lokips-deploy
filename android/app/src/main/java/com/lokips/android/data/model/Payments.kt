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

/**
 * `GET /payments/config` — whether the gateway is live at all. [live] false means
 * the backend runs the dev provider, which settles every order the moment it is
 * created, so no checkout sheet should be opened.
 */
@Serializable
data class PaymentsConfig(
    val provider: String = "",
    val live: Boolean = false,
    val currency: String = "INR",
)

/**
 * `POST /payments/verify` — the three fields Razorpay's checkout hands back plus
 * our own order id. [razorpaySignature] is HMAC-SHA256("<order_id>|<payment_id>")
 * under the API key secret, so the server can prove the client didn't invent it.
 */
@Serializable
data class VerifyPaymentBody(
    val orderId: String,
    val razorpayOrderId: String,
    val razorpayPaymentId: String,
    val razorpaySignature: String,
)

/**
 * Verify result. [paid] true = the entitlement has been granted. [pending] means
 * the provider hasn't captured yet and the webhook will finish the job, so the
 * client should fall back to polling rather than report a failure.
 */
@Serializable
data class VerifyPaymentResponse(
    val ok: Boolean = false,
    val paid: Boolean = false,
    val pending: Boolean = false,
    val alreadySettled: Boolean = false,
    val order: PaymentOrder? = null,
)

/**
 * `POST /payments/failed` — a checkout-reported decline. Only ever moves an
 * order `created → failed`, so it can't contradict a payment the provider
 * confirmed. A *dismissed* sheet is deliberately NOT reported: cancelling is not
 * a failure.
 */
@Serializable
data class PaymentFailedBody(
    val orderId: String,
    val reason: String? = null,
    val razorpayPaymentId: String? = null,
)
