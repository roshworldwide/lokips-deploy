package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.core.payments.RazorpayCheckout
import com.lokips.android.data.model.CreateOrderBody
import com.lokips.android.data.model.OrderResponse
import com.lokips.android.data.model.PaymentFailedBody
import com.lokips.android.data.model.PaymentsConfig
import com.lokips.android.data.model.VerifyPaymentBody
import com.lokips.android.data.remote.LokipsApi
import com.lokips.android.store.SessionManager
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The whole payment path: create a server-priced order, take the money through
 * Razorpay's native checkout sheet, and settle it.
 *
 * The settlement chain mirrors what the backend expects (see its PAYMENTS.md):
 *
 * ```
 * POST /payments/orders (or /premium/subscribe, /me/job-credits/buy)
 *        │  → { order, razorpay: { keyId, orderId, amount, currency } }
 *        ▼
 * Razorpay native sheet  → (razorpay_order_id, payment_id, signature)
 *        ▼
 * POST /payments/verify  → signature checked under the API key secret, the
 *        │                 payment read back from Razorpay, entitlement granted
 *        ▼
 * GET /payments/orders/:id (poll)  ← backstop only, for a verify we couldn't send
 * ```
 *
 * Verify-first is the point. Polling alone — which is what this repository used
 * to do, with no checkout at all — meant a payer could be charged and get
 * nothing whenever the webhook was slow, unreachable, or unconfigured, and the
 * UI could not tell that apart from a decline.
 *
 * Amounts are never sent from here: the server prices every order from a fixed
 * table and ignores a client-supplied amount.
 */
@Singleton
class PaymentsRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
    private val checkout: RazorpayCheckout,
    private val sessionManager: SessionManager,
) {
    /** Terminal result of a purchase. */
    enum class PaymentOutcome {
        PAID,

        /** Razorpay declined it, or the order reached `failed`. */
        FAILED,

        /** The payer dismissed the sheet. Not an error — say nothing. */
        CANCELLED,

        /**
         * Money may well have moved, but we never got a confirmation. Callers
         * must NOT claim success, and must not claim failure either.
         */
        TIMED_OUT,
    }

    /** Cached because it can't change without a backend restart. */
    private var cachedConfig: PaymentsConfig? = null
    private val configLock = Mutex()

    /**
     * `GET /payments/config`. Null when it can't be read — treated as "assume
     * live", since refusing to open checkout on a transient network blip would
     * strand a paying customer.
     */
    suspend fun config(): PaymentsConfig? = configLock.withLock {
        cachedConfig ?: runCatching { apiCall(json) { api.paymentsConfig() } }
            .getOrNull()
            ?.also { cachedConfig = it }
    }

    /**
     * Create an order (`POST /payments/orders`) then settle it. Used by ad
     * campaigns, which are activated by paying for them.
     */
    suspend fun purchase(kind: String, ref: Map<String, String>): PaymentOutcome {
        val resp = runCatching {
            apiCall(json) { api.createPaymentOrder(CreateOrderBody(kind, ref)) }
        }.getOrNull() ?: return PaymentOutcome.FAILED
        return settle(resp)
    }

    /**
     * Settle an order already created by a purchase endpoint — the shared tail of
     * subscriptions (`/premium/subscribe`), Work credits (`/me/job-credits/buy`)
     * and ads.
     */
    suspend fun settle(response: OrderResponse): PaymentOutcome {
        when (response.order.status) {
            // Free orders, and every order when the backend runs the dev
            // provider, come back already settled — no sheet to open.
            "paid" -> return PaymentOutcome.PAID
            "failed" -> return PaymentOutcome.FAILED
        }

        val handoff = response.razorpay
        val keyId = handoff?.keyId?.takeIf { it.isNotBlank() }
        val providerOrderId = handoff?.orderId?.takeIf { it.isNotBlank() }

        if (keyId == null || providerOrderId == null) {
            // Unpaid and no checkout handle. On a non-live gateway that's just a
            // settlement we haven't observed yet, so give the poll a short window;
            // on a live one it means the order was created without a provider
            // order, which no amount of waiting will fix.
            val live = config()?.live ?: true
            return if (live) PaymentOutcome.FAILED
            else pollUntilSettled(response.order.id, timeoutMs = SHORT_POLL_MS)
        }

        val user = sessionManager.user
        val result = checkout.open(
            RazorpayCheckout.Request(
                keyId = keyId,
                providerOrderId = providerOrderId,
                amountPaise = handoff.amount,
                currency = handoff.currency,
                description = describe(response),
                prefillEmail = user?.email,
                prefillContact = user?.phone,
            ),
        )

        return when (result) {
            is RazorpayCheckout.Result.Success -> verify(response.order.id, result)

            // Mirrors the web client: a dismissed sheet reports nothing and shows
            // no error. The order is simply left at `created`.
            RazorpayCheckout.Result.Cancelled -> PaymentOutcome.CANCELLED

            is RazorpayCheckout.Result.Error -> {
                reportFailed(response.order.id, result.description, result.paymentId)
                PaymentOutcome.FAILED
            }

            // We never got as far as taking money, so nothing to report and
            // nothing to wait for.
            is RazorpayCheckout.Result.Unavailable -> PaymentOutcome.FAILED

            // The sheet was up and then went quiet. We genuinely don't know
            // whether the payer paid, so ask the server instead of guessing.
            RazorpayCheckout.Result.Abandoned -> pollUntilSettled(response.order.id)
        }
    }

    /**
     * Hand the signed checkout callback to the server. A verify we couldn't
     * deliver — or one the provider hasn't captured yet — falls back to the
     * webhook via polling rather than reporting a failure the payer's bank
     * statement would contradict.
     */
    private suspend fun verify(
        orderId: String,
        result: RazorpayCheckout.Result.Success,
    ): PaymentOutcome {
        val razorpayOrderId = result.orderId
        val signature = result.signature
        if (razorpayOrderId.isNullOrBlank() || signature.isNullOrBlank()) {
            // Nothing to verify with (the SDK omits these for some flows); the
            // webhook is the only remaining path.
            return pollUntilSettled(orderId)
        }

        val verified = runCatching {
            apiCall(json) {
                api.verifyPayment(
                    VerifyPaymentBody(
                        orderId = orderId,
                        razorpayOrderId = razorpayOrderId,
                        razorpayPaymentId = result.paymentId,
                        razorpaySignature = signature,
                    ),
                )
            }
        }.getOrNull() ?: return pollUntilSettled(orderId) // verify unreachable → backstop

        return when {
            verified.paid -> PaymentOutcome.PAID
            // created/authorized-but-not-captured: the webhook will finish it.
            verified.pending -> pollUntilSettled(orderId)
            else -> PaymentOutcome.FAILED
        }
    }

    /** Best-effort — a failure we couldn't record is not worth failing the flow over. */
    private suspend fun reportFailed(orderId: String, reason: String?, paymentId: String?) {
        runCatching {
            apiCall(json) {
                api.reportPaymentFailed(
                    PaymentFailedBody(
                        orderId = orderId,
                        reason = reason?.take(500),
                        razorpayPaymentId = paymentId,
                    ),
                )
            }
        }
    }

    /**
     * Poll `GET /payments/orders/:id` every 2s until the order is `paid`/`failed`
     * or [timeoutMs] elapses. Transient fetch failures are ignored between ticks.
     *
     * This is now a backstop rather than the settlement oracle: it only runs when
     * the verify call couldn't be made or the payment isn't captured yet.
     */
    suspend fun pollUntilSettled(orderId: String, timeoutMs: Long = POLL_MS): PaymentOutcome {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            val order = runCatching {
                apiCall(json) { api.fetchPaymentOrder(orderId).order }
            }.getOrNull()
            when (order?.status) {
                "paid" -> return PaymentOutcome.PAID
                "failed" -> return PaymentOutcome.FAILED
            }
            delay(POLL_INTERVAL_MS)
        }
        return PaymentOutcome.TIMED_OUT
    }

    /** What the payer sees on the Razorpay sheet. */
    private fun describe(response: OrderResponse): String = when (response.order.kind) {
        "premium" -> "Lokips Subscription"
        "job_credits" -> "Lokips Work credits"
        "ads" -> "Lokips ad campaign"
        "service_booking" -> "Lokips service booking"
        else -> "Lokips"
    }

    private companion object {
        const val POLL_INTERVAL_MS = 2_000L

        /** Webhook backstop after a real payment — generous, money has moved. */
        const val POLL_MS = 120_000L

        /** Dev/free settlement that simply hasn't landed yet. */
        const val SHORT_POLL_MS = 15_000L
    }
}
